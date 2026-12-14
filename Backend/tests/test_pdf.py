import base64
import json
from pathlib import Path

import pytest
from test_service import model_recipe

from foodfolio import handler, pdf, service
from foodfolio.errors import ApiError
from foodfolio.schemas import PdfImport

FIXTURES = Path(__file__).parent / "fixtures"
# book.pdf is the app's own recipe book (util/recipeBook.js) printed by Chromium,
# the engine expo-print uses on Android. other.pdf is a plain recipe PDF.


def b64(name: str) -> str:
    return base64.b64encode((FIXTURES / name).read_bytes()).decode()


def block(data) -> str:
    raw = json.dumps(data, ensure_ascii=False).encode()
    return f"#FFREC1#\n{base64.b64encode(raw).decode()}\n#FFEND#"


def test_foodfolio_book_comes_back_exactly_without_the_model(monkeypatch):
    monkeypatch.setattr(service.llm, "extract_recipe", lambda **kw: pytest.fail("no model call"))
    recipes = service.import_pdf(PdfImport(pdf=b64("book.pdf"), categories=["קינוחים"]))
    assert [r.title for r in recipes] == [
        "שקשוקה ירוקה",
        'עוגת גזר "של סבתא" <מיוחדת>',
        "סלט עדשים 🥗",
    ]
    first = recipes[0]
    assert first.total_time == "25 דקות" and first.total_minutes == 25
    assert first.source_url == "https://www.instagram.com/reel/C1abc/"
    assert [i.name for i in first.ingredients] == ["ביצים", "תרד", "שמנת מתוקה"]
    assert first.ingredients[2].quantity == 0.5 and first.ingredients[2].optional
    assert first.steps[1] == "מוסיפים תרד ומבשלים 5 דקות."
    assert recipes[1].suggested_category == "קינוחים"
    assert recipes[0].suggested_category is None  # "ארוחות בוקר" is not a user category


def test_other_pdf_text_goes_to_the_model(monkeypatch):
    seen = {}

    def fake_extract(*, text, image_b64, categories):
        seen["text"] = text
        return model_recipe()

    monkeypatch.setattr(service.llm, "extract_recipe", fake_extract)
    recipes = service.import_pdf(PdfImport(pdf=b64("other.pdf")))
    assert len(recipes) == 1 and "Banana bread" in seen["text"]


def test_embedded_data_is_cleaned():
    text = "\n".join(
        [
            block(
                {
                    "title": "  מרק  ",
                    "servings": 500,
                    "ingredients": [
                        {"name": "גזר", "quantity": -3, "unit": "furlong", "department": "חלל"},
                        {"name": " ", "quantity": 1},
                        "junk",
                    ],
                    "steps": ["  לבשל ", ""],
                    "fridge_days": 99,
                    "source_url": "javascript:alert(1)",
                }
            ),
            block({"title": "no steps", "ingredients": [{"name": "x"}], "steps": []}),
            "#FFREC1#not-base64!#FFEND#",
            block(["not", "a", "dict"]),
        ]
    )
    [recipe] = pdf.embedded_recipes(text, [])
    assert recipe["title"] == "מרק" and recipe["servings"] == 4
    assert recipe["ingredients"] == [
        {
            "name": "גזר",
            "quantity": 1.0,
            "unit": "יחידה",
            "department": "אחר",
            "estimated": False,
            "optional": False,
            "group": None,
        }
    ]
    assert recipe["steps"] == ["לבשל"]
    assert recipe["fridge_days"] is None and recipe["source_url"] is None


def test_wrapped_block_is_read():
    data = {"title": "t", "ingredients": [{"name": "x", "unit": 'ק"ג'}], "steps": ["s"]}
    raw = base64.b64encode(json.dumps(data).encode()).decode()
    text = f"#FFREC1#\n{raw[:10]}\n{raw[10:]}\n#FFEND#"
    [recipe] = pdf.embedded_recipes(text, [])
    assert recipe["ingredients"][0]["unit"] == 'ק"ג'


@pytest.mark.parametrize(
    ("payload", "message"),
    [
        ("not base64!!" * 20, "base64"),
        (base64.b64encode(b"hello world" * 20).decode(), "not a PDF"),
    ],
)
def test_bad_files_are_rejected(payload, message):
    with pytest.raises(ApiError) as err:
        service.import_pdf(PdfImport(pdf=payload))
    assert err.value.status == 400 and message in err.value.message


def test_route_returns_a_list(monkeypatch):
    monkeypatch.setattr(handler, "enforce_limits", lambda **kw: None)
    event = {
        "requestContext": {
            "http": {"method": "POST", "path": "/import-pdf", "sourceIp": "1.2.3.4"}
        },
        "headers": {"X-Install-Id": "abcdef123456"},
        "body": json.dumps({"pdf": b64("book.pdf")}),
    }
    res = handler.lambda_handler(event, None)
    body = json.loads(res["body"])
    assert res["statusCode"] == 200 and len(body["recipes"]) == 3


def _bomb_pdf(inflated_bytes: int) -> bytes:
    """A small valid PDF whose page content stream inflates to `inflated_bytes`."""
    import io
    import zlib

    import pypdf
    from pypdf.generic import EncodedStreamObject, NameObject

    writer = pypdf.PdfWriter()
    page = writer.add_blank_page(100, 100)
    stream = EncodedStreamObject()
    stream._data = zlib.compress(b"BT ET " * (inflated_bytes // 6), 1)
    stream[NameObject("/Filter")] = NameObject("/FlateDecode")
    page[NameObject("/Contents")] = writer._add_object(stream)
    out = io.BytesIO()
    writer.write(out)
    return out.getvalue()


def test_pypdf_decompression_limits_are_tightened_while_reading(monkeypatch):
    import pypdf

    seen = {}

    class Reader:
        is_encrypted = False
        pages = []

        def __init__(self, *a, **k):
            config = pypdf.get_configuration()
            seen["zlib"] = config.zlib_maximum_output_length
            seen["declared"] = config.maximum_declared_stream_length

    monkeypatch.setattr(pdf, "PdfReader", Reader)
    pdf.pdf_text(b"%PDF")
    assert seen["zlib"] <= 8_000_000 and seen["declared"] <= 8_000_000
    assert pypdf.get_configuration().zlib_maximum_output_length == 75_000_000  # restored


def test_decompression_bomb_yields_no_text_quickly():
    import time

    data = _bomb_pdf(60_000_000)  # a quarter of a megabyte on the wire, 60 MB inflated
    assert len(data) < 400_000
    started = time.monotonic()
    try:
        text = pdf.pdf_text(data)
    except ApiError as err:
        assert err.status == 400
    else:
        assert text.strip() == ""
    assert time.monotonic() - started < pdf.MAX_PARSE_SECONDS


@pytest.mark.parametrize("error", [ValueError("x"), KeyError("x"), RecursionError(), MemoryError()])
def test_any_pypdf_failure_is_the_user_facing_error(monkeypatch, error):
    def boom(*args, **kwargs):
        raise error

    monkeypatch.setattr(pdf, "PdfReader", boom)
    with pytest.raises(ApiError) as err:
        pdf.pdf_text(b"%PDF-1.4 garbage")
    assert err.value.status == 400 and "could not be read" in err.value.message


def test_extracted_text_is_capped(monkeypatch):
    class Page:
        def extract_text(self):
            return "x" * 400_000

    class Reader:
        is_encrypted = False
        pages = [Page()] * 80

        def __init__(self, *a, **k):
            pass

    monkeypatch.setattr(pdf, "PdfReader", Reader)
    assert len(pdf.pdf_text(b"%PDF")) <= pdf.MAX_TEXT_CHARS


def test_parse_deadline(monkeypatch):
    class Page:
        def extract_text(self):
            return "x"

    class Reader:
        is_encrypted = False
        pages = [Page()] * 5

        def __init__(self, *a, **k):
            pass

    monkeypatch.setattr(pdf, "PdfReader", Reader)
    monkeypatch.setattr(pdf, "MAX_PARSE_SECONDS", -1.0)
    with pytest.raises(ApiError) as err:
        pdf.pdf_text(b"%PDF")
    assert err.value.status == 400


def test_steps_keep_their_parts():
    data = {
        "title": "עוגה",
        "ingredients": [{"name": "שמנת"}],
        "steps": ["מקציפים", " ", "ממיסים"],
        "step_groups": ["לקרם", "לקרם", "לגנאש"],
    }
    [recipe] = pdf.embedded_recipes(block(data), [])
    assert recipe["steps"] == ["מקציפים", "ממיסים"]
    assert recipe["step_groups"] == ["לקרם", "לגנאש"]
    # Books shared by older versions have no parts, and junk must not fail the import.
    for junk in (None, "x", [None]):
        [recipe] = pdf.embedded_recipes(block({**data, "step_groups": junk}), [])
        assert recipe["step_groups"] == []
