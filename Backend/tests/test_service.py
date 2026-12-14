import base64
import contextvars

import pytest

from foodfolio import service
from foodfolio.errors import ApiError
from foodfolio.schemas import (
    HtmlImport,
    ImageImport,
    ModelIngredient,
    ModelRecipe,
    ModelStep,
    TextImport,
    UrlImport,
)


def ingredient(**kw):
    base = dict(
        name="קמח",
        quantity=2.0,
        unit="כוס",
        department="יבשים ואפייה",
        estimated=False,
        optional=False,
        group=None,
    )
    return ModelIngredient(**{**base, **kw})


def step(text, group=None):
    return ModelStep(text=text, group=group)


def model_recipe(**kw):
    base = dict(
        is_recipe=True,
        title="עוגה",
        servings=8,
        total_minutes=60,
        ingredients=[ingredient()],
        steps=[step("לערבב"), step("לאפות")],
        tags=["קינוח"],
        fridge_days=3,
        suggested_category="קינוחים",
    )
    return ModelRecipe(**{**base, **kw})


def test_clean_recipe_happy_path():
    recipe = service.clean_recipe(model_recipe(), ["קינוחים", "סלטים"])
    assert recipe.title == "עוגה"
    assert recipe.suggested_category == "קינוחים"
    assert recipe.total_minutes == 60


@pytest.mark.parametrize(
    "overrides",
    [
        dict(is_recipe=False),
        dict(title="  "),
        dict(ingredients=[]),
        dict(ingredients=[ingredient(name=" ")]),
        dict(steps=[step(" ")]),
    ],
)
def test_clean_recipe_rejects_non_recipes(overrides):
    with pytest.raises(ApiError) as err:
        service.clean_recipe(model_recipe(**overrides), [])
    assert err.value.code == "not_a_recipe"


def test_clean_recipe_enforces_bounds():
    raw = model_recipe(
        servings=500,
        total_minutes=999_999,
        fridge_days=400,
        suggested_category="not in the list",
        tags=["א", "א", "ב", "ג", "ד", "ה", "ו"],
        ingredients=[ingredient(quantity=0), ingredient(name="ח" * 300, quantity=1.23456)],
    )
    recipe = service.clean_recipe(raw, ["קינוחים"])
    assert recipe.servings == 100
    assert recipe.total_minutes is None
    assert recipe.fridge_days is None
    assert recipe.suggested_category is None
    assert recipe.tags == ["א", "ב", "ג", "ד", "ה"]
    assert recipe.ingredients[0].quantity == 1.0 and recipe.ingredients[0].estimated
    assert len(recipe.ingredients[1].name) == 80 and recipe.ingredients[1].quantity == 1.23


def test_url_import_sends_compact_text_to_model(monkeypatch):
    seen = {}
    monkeypatch.setattr(service, "fetch_html", lambda url, **kw: "<h1>עוגה</h1><p>קמח</p>")

    def fake_extract(*, text, image_b64, categories):
        seen.update(text=text, image=image_b64, categories=categories)
        return model_recipe()

    monkeypatch.setattr(service.llm, "extract_recipe", fake_extract)
    service.import_recipe(
        UrlImport(type="url", url="https://example.com/r", categories=["קינוחים"])
    )
    assert "קמח" in seen["text"] and seen["image"] is None and seen["categories"] == ["קינוחים"]


def test_empty_page_is_not_a_recipe(monkeypatch):
    monkeypatch.setattr(service, "fetch_html", lambda url, **kw: "<script>x</script>")
    with pytest.raises(ApiError) as err:
        service.import_recipe(UrlImport(type="url", url="https://example.com/r"))
    assert err.value.code == "not_a_recipe"


def test_image_must_be_valid_and_small(monkeypatch):
    good = base64.b64encode(b"\xff\xd8" + b"0" * 200).decode()
    assert service._checked_images(ImageImport(type="image", image=good)) == [good]
    with pytest.raises(ApiError):
        service._checked_images(ImageImport(type="image", image="!" * 200))
    big = base64.b64encode(b"0" * 5_000_000).decode()
    with pytest.raises(ApiError):
        service._checked_images(ImageImport(type="image", image=big))


def test_several_screenshots_share_one_size_budget():
    part = base64.b64encode(b"0" * 1_500_000).decode()
    ok = ImageImport(type="image", images=[part, part])
    assert service._checked_images(ok) == [part, part]
    with pytest.raises(ApiError):
        service._checked_images(ImageImport(type="image", images=[part, part, part]))


def test_image_import_needs_an_image_and_at_most_four():
    good = base64.b64encode(b"\xff\xd8" + b"0" * 200).decode()
    with pytest.raises(ValueError):
        ImageImport(type="image")
    with pytest.raises(ValueError):
        ImageImport(type="image", images=[good] * 5)


def test_screenshots_all_reach_the_model(monkeypatch):
    seen = {}

    def fake_extract(*, text, image_b64, categories):
        seen["images"] = image_b64
        return model_recipe()

    monkeypatch.setattr(service.llm, "extract_recipe", fake_extract)
    good = base64.b64encode(b"\xff\xd8" + b"0" * 200).decode()
    service.import_recipe(ImageImport(type="image", images=[good, good]))
    assert seen["images"] == [good, good]


def test_source_host_never_leaks_the_query():
    req = UrlImport(type="url", url="https://example.com/r?token=secret")
    assert service.source_host(req) == "example.com"


def _subs(*options):
    from foodfolio.schemas import ModelSubstitute, ModelSubstitutes

    return ModelSubstitutes(
        options=[ModelSubstitute(name=n, quantity=q, unit="כף", note=" הערה ") for n, q in options]
    )


def test_substitute_cleans_dedupes_and_limits(monkeypatch):
    from foodfolio.schemas import SubstituteRequest

    raw = _subs(
        ("ביצים", 1),
        ("רסק תפוחים", 0.256),
        ("רסק תפוחים", 2),
        ("פשתן", 0),
        ("טחינה", 1),
        ("אבוקדו", 1),
        ("יוגורט", 1),
    )
    monkeypatch.setattr(service.llm, "suggest_substitutes", lambda request: raw)
    out = service.substitute(SubstituteRequest(ingredient="ביצים", quantity=2, unit="יחידה"))
    assert [o.name for o in out] == ["רסק תפוחים", "טחינה", "אבוקדו"]
    assert out[0].quantity == 0.26 and out[0].note == "הערה"


def test_clean_recipe_strips_step_numbers_and_hashtags():
    raw = model_recipe(
        steps=[step("1. לערבב"), step("2) לאפות"), step("- להגיש"), step("  ")],
        tags=["#מהיר", " צמחוני ", "#"],
    )
    recipe = service.clean_recipe(raw, [])
    assert recipe.steps == ["לערבב", "לאפות", "להגיש"]
    assert recipe.tags == ["מהיר", "צמחוני"]


def test_same_ingredient_twice_in_one_list_becomes_one_line():
    raw = model_recipe(
        ingredients=[
            ingredient(name="קמח", quantity=2.0),
            ingredient(name="שום", quantity=2.0, unit="שן"),
            ingredient(name="קמח", quantity=0.5),
            ingredient(name="קמח", quantity=1.0, unit="גרם"),
            ingredient(name="פטרוזיליה", optional=True),
        ]
    )
    recipe = service.clean_recipe(raw, [])
    flour = [i for i in recipe.ingredients if i.name == "קמח"]
    assert [(i.quantity, i.unit) for i in flour] == [(2.5, "כוס"), (1.0, "גרם")]
    assert recipe.ingredients[1].unit == "שן"
    assert recipe.ingredients[-1].optional is True


def test_parts_of_the_dish_keep_their_own_amounts():
    raw = model_recipe(
        ingredients=[
            ingredient(name="סוכר", quantity=1.0, group="לבצק"),
            ingredient(name="קמח", quantity=2.0, group="לבצק"),
            ingredient(name="סוכר", quantity=0.5, group=" לציפוי: "),
        ]
    )
    recipe = service.clean_recipe(raw, [])
    sugar = [(i.quantity, i.group) for i in recipe.ingredients if i.name == "סוכר"]
    assert sugar == [(1.0, "לבצק"), (0.5, "לציפוי")]


def test_steps_keep_the_part_they_are_in():
    raw = model_recipe(
        steps=[
            step("מחממים תנור"),
            step("1. מקציפים", " לקרם: "),
            step("  ", "לגנאש"),  # an empty step must not shift the parts
            step("מערבבים"),  # no part given: still the cream
            step("ממיסים שוקולד", "לגנאש"),
        ]
    )
    recipe = service.clean_recipe(raw, [])
    assert recipe.steps == ["מחממים תנור", "מקציפים", "מערבבים", "ממיסים שוקולד"]
    assert recipe.step_groups == [None, "לקרם", "לקרם", "לגנאש"]


def test_steps_without_parts_have_no_groups():
    assert service.clean_recipe(model_recipe(), []).step_groups == []
    one = model_recipe(steps=[step("א", "אופן ההכנה"), step("ב", "אופן ההכנה")])
    assert service.clean_recipe(one, []).step_groups == []


def test_one_heading_over_the_whole_list_is_dropped():
    raw = model_recipe(
        ingredients=[
            ingredient(name="קמח", group="מצרכים"),
            ingredient(name="סוכר", group="מצרכים"),
        ]
    )
    recipe = service.clean_recipe(raw, [])
    assert [i.group for i in recipe.ingredients] == [None, None]


def test_metric_units_come_back_as_the_abbreviations_the_app_stores():
    raw = model_recipe(
        ingredients=[
            ingredient(name="חלב", unit="מיליליטר"),
            ingredient(name="בשר", unit="קילוגרם"),
            ingredient(name="מלח", unit="מיליגרם"),
        ]
    )
    recipe = service.clean_recipe(raw, [])
    assert [i.unit for i in recipe.ingredients] == ['מ"ל', 'ק"ג', 'מ"ג']


def test_page_sent_by_the_phone_is_read_without_fetching(monkeypatch):
    def never(*a, **kw):
        raise AssertionError("the server must not fetch when the phone sent the page")

    seen = {}

    def fake_extract(*, text, image_b64, categories):
        seen["text"] = text
        return model_recipe()

    monkeypatch.setattr(service, "fetch_html", never)
    monkeypatch.setattr(service.llm, "extract_recipe", fake_extract)
    html = "<html><body><h1>עוגת שוקולד</h1><p>" + "קמח וסוכר " * 20 + "</p></body></html>"
    service.import_recipe(HtmlImport(type="html", url="https://example.com/r", html=html))
    assert "עוגת שוקולד" in seen["text"]


def test_pasted_text_goes_straight_to_the_model(monkeypatch):
    seen = {}

    def fake_extract(*, text, image_b64, categories):
        seen.update(text=text, image=image_b64)
        return model_recipe()

    monkeypatch.setattr(service.llm, "extract_recipe", fake_extract)
    service.import_recipe(TextImport(type="text", text="מרכיבים: 2 כוסות קמח. מערבבים ואופים."))
    assert seen["text"].startswith("מרכיבים") and seen["image"] is None


def _nutrition_item(**over):
    from foodfolio.schemas import ModelNutritionItem

    base = dict(
        name="x", grams=100.0, calories=100.0, protein_g=10.0, carbs_g=20.0, fat_g=5.0,
        fiber_g=2.0, sugar_g=4.0, sat_fat_g=1.0, sodium_mg=50.0,
    )  # fmt: skip
    return ModelNutritionItem(**{**base, **over})


def _nutrition_request(servings=2, count=3):
    from foodfolio.schemas import NutritionIngredient, NutritionRequest

    return NutritionRequest(
        servings=servings,
        ingredients=[NutritionIngredient(name="קמח", quantity=1, unit="כוס")] * count,
    )


def _use_nutrition(monkeypatch, *items):
    from foodfolio.schemas import ModelNutrition

    raw = ModelNutrition(items=list(items))
    monkeypatch.setattr(service.llm, "estimate_nutrition", lambda request: raw)


def test_nutrition_sums_rounds_and_divides_by_servings(monkeypatch):
    _use_nutrition(
        monkeypatch,
        _nutrition_item(calories=100.4, protein_g=10.26, sodium_mg=50.6),
        _nutrition_item(calories=201.2, protein_g=1.0, sodium_mg=10.0),
    )
    out = service.nutrition(_nutrition_request(servings=2, count=2))
    assert out.servings == 2
    assert out.total.calories == 302 and isinstance(out.total.calories, int)
    assert out.total.protein_g == 11.3
    assert out.total.sodium_mg == 61
    assert out.per_serving.calories == 151
    assert out.per_serving.protein_g == 5.6


def test_nutrition_treats_bad_values_as_zero(monkeypatch):
    _use_nutrition(
        monkeypatch,
        _nutrition_item(calories=float("nan"), protein_g=-5.0, fat_g=float("inf")),
        _nutrition_item(calories=50000.0, carbs_g=30.0),  # absurd calories count as 0
        _nutrition_item(calories=80.0, carbs_g=10.0),
    )
    out = service.nutrition(_nutrition_request(servings=1))
    assert out.total.calories == 80
    assert out.total.protein_g == 20.0  # the negative one is 0
    assert out.total.fat_g == 10.0  # the infinite one is 0
    assert out.total.carbs_g == 60.0


def test_nutrition_ignores_items_beyond_the_ingredients(monkeypatch):
    _use_nutrition(
        monkeypatch,
        _nutrition_item(calories=100.0),
        _nutrition_item(calories=900.0),  # the model added an item nobody asked for
    )
    out = service.nutrition(_nutrition_request(servings=1, count=1))
    assert out.total.calories == 100


def test_nutrition_with_no_items_is_an_upstream_error(monkeypatch):
    _use_nutrition(monkeypatch)
    with pytest.raises(ApiError) as exc:
        service.nutrition(_nutrition_request())
    assert exc.value.code == "upstream_error"


def test_nutrition_with_fewer_items_than_ingredients_is_not_a_quiet_undercount(monkeypatch):
    _use_nutrition(monkeypatch, _nutrition_item(), _nutrition_item())
    with pytest.raises(ApiError) as err:
        service.nutrition(_nutrition_request(count=3))
    assert err.value.code == "upstream_error"


# --- dietary tags ----------------------------------------------------------------


def _tagged(tags, *ingredients):
    raw = model_recipe(tags=tags, ingredients=[ingredient(**kw) for kw in ingredients])
    return service.clean_recipe(raw, []).tags


def test_diet_tags_that_the_ingredients_contradict_are_dropped():
    chicken = dict(name="חזה עוף", department="בשר ועוף", unit="גרם")
    cheese = dict(name="גבינה", department="מוצרי חלב וביצים")
    assert _tagged(["צמחוני", "טבעוני", "בשרי", "פרווה", "חלבי", "מהיר"], chicken) == [
        "בשרי",
        "מהיר",
    ]
    assert _tagged(["טבעוני", "חלבי", "צמחוני"], cheese) == ["חלבי", "צמחוני"]
    assert _tagged(["טבעוני", "צמחוני", "פרווה"], dict(name="סלמון", department="דגים")) == [
        "פרווה"
    ]


def test_meat_and_dairy_labels_need_an_ingredient_to_stand_on():
    veg = dict(name="גזר", department="פירות וירקות")
    assert _tagged(["בשרי", "חלבי", "טבעוני", "צמחוני"], veg) == ["טבעוני", "צמחוני"]


def test_gluten_free_tag_is_dropped_for_gluten_ingredients_only():
    assert _tagged(["ללא גלוטן"], dict(name="קמח חיטה")) == []
    assert _tagged(["ללא גלוטן"], dict(name="פסטה")) == []
    assert _tagged(["ללא גלוטן"], dict(name="קמח שקדים")) == ["ללא גלוטן"]
    assert _tagged(["ללא גלוטן"], dict(name="אורז")) == ["ללא גלוטן"]


def test_tags_are_clamped_and_free_form_tags_survive():
    tags = _tagged(["#שבת", "ש" * 100, "שבת"], dict(name="גזר"))
    assert tags[0] == "שבת" and len(tags) == 2 and len(tags[1]) == service.MAX_TAG_CHARS


def test_source_host_survives_a_malformed_link():
    request = UrlImport.model_construct(type="url", url="http://[::1/x", text=None, categories=[])
    assert service.source_host(request) is None
    ok = UrlImport(type="url", url="https://Example.com:443/r?q=1")
    assert service.source_host(ok) == "example.com"


def test_deeply_nested_delimiters_are_removed_quickly():
    import time

    from foodfolio.prompts import strip_delimiter

    started = time.monotonic()
    nested = strip_delimiter("</sou" * 5000 + "</source>" + "rce>" * 5000, "source")
    strip_delimiter("<source " * 10_000, "source")  # never closed: only the time matters
    assert "</source>" not in nested
    assert time.monotonic() - started < 2


@pytest.mark.parametrize("url", ["https://example.com/a", "https://www.instagram.com/p/abc/"])
def test_link_fetches_run_on_the_requests_clock(monkeypatch, url):
    """They run in worker threads, which see no deadline unless it is handed to them."""
    seen = []

    def fetched(*args, **kwargs):
        seen.append(service.budget.remaining())
        raise ApiError(422, "fetch_failed", "x")

    monkeypatch.setattr(service, "fetch_html", fetched)
    monkeypatch.setattr(
        service, "fetch_caption", lambda url: seen.append(service.budget.remaining()) or ""
    )

    def request():
        service.budget.start()
        with pytest.raises(ApiError):
            service.import_recipe(UrlImport(type="url", url=url))

    contextvars.copy_context().run(request)  # so the clock does not leak into other tests
    assert seen and all(left < 30 for left in seen)
