import json

import pytest

from foodfolio import handler
from foodfolio.errors import ApiError, rate_limited, upstream_error
from foodfolio.schemas import Ingredient, Recipe

RECIPE = Recipe(
    title="עוגה",
    servings=4,
    total_minutes=30,
    ingredients=[Ingredient(name="קמח", quantity=1.0, unit="כוס", department="אחר")],
    steps=["לאפות"],
    tags=[],
    fridge_days=None,
    suggested_category=None,
)


def event(body, *, method="POST", path="/import", install="abcdef123456", ip="1.2.3.4"):
    return {
        "requestContext": {"http": {"method": method, "path": path, "sourceIp": ip}},
        "headers": {"X-Install-Id": install} if install else {},
        "body": body if isinstance(body, str) else json.dumps(body),
    }


@pytest.fixture(autouse=True)
def stubs(monkeypatch):
    calls = []
    monkeypatch.setattr(handler, "enforce_limits", lambda **kw: calls.append(kw))
    monkeypatch.setattr(handler, "import_recipe", lambda request: RECIPE)
    return calls


def call(ev):
    res = handler.lambda_handler(ev, None)
    return res["statusCode"], json.loads(res["body"])


def test_success_returns_recipe(stubs):
    status, body = call(event({"type": "url", "url": "https://example.com/r"}))
    assert status == 200 and body["recipe"]["title"] == "עוגה"
    assert stubs == [{"install_id": "abcdef123456", "source_ip": "1.2.3.4"}]


def test_hebrew_is_not_escaped():
    res = handler.lambda_handler(event({"type": "url", "url": "https://example.com/r"}), None)
    assert "עוגה" in res["body"]


@pytest.mark.parametrize(
    "ev",
    [
        event("not json"),
        event({"type": "carrier-pigeon"}),
        event({"type": "url"}),
        event({"type": "url", "url": "https://example.com/r"}, install=None),
        event({"type": "url", "url": "https://example.com/r"}, install="short"),
    ],
)
def test_bad_requests_are_400(ev):
    status, body = call(ev)
    assert status == 400 and body["error"]["code"] == "bad_request"


def test_unknown_route_is_404():
    assert call(event({}, path="/other"))[0] == 404
    assert call(event({}, method="GET"))[0] == 404


def test_rate_limit_is_checked_before_the_model(monkeypatch):
    def deny(**kw):
        raise rate_limited()

    monkeypatch.setattr(handler, "enforce_limits", deny)
    monkeypatch.setattr(handler, "import_recipe", lambda r: pytest.fail("model must not be called"))
    status, body = call(event({"type": "url", "url": "https://example.com/r"}))
    assert status == 429 and body["error"]["code"] == "rate_limited"


def test_api_errors_map_to_their_status(monkeypatch):
    def fail(request):
        raise ApiError(422, "not_a_recipe", "nope")

    monkeypatch.setattr(handler, "import_recipe", fail)
    assert call(event({"type": "url", "url": "https://example.com/r"}))[0] == 422


def test_unexpected_errors_do_not_leak_details(monkeypatch):
    def boom(request):
        raise RuntimeError("secret internals")

    monkeypatch.setattr(handler, "import_recipe", boom)
    status, body = call(event({"type": "url", "url": "https://example.com/r"}))
    assert status == 500 and "secret" not in json.dumps(body)


def test_oversized_body_is_rejected(monkeypatch):
    monkeypatch.setattr(handler, "MAX_BODY_BYTES", 50)
    assert call(event({"type": "url", "url": "https://example.com/" + "a" * 100}))[0] == 413


def test_substitute_route(monkeypatch):
    from foodfolio.schemas import Substitute

    opts = [Substitute(name="טחינה", quantity=2.0, unit="כף", note="עם מים")]
    monkeypatch.setattr(handler, "substitute", lambda request: opts)
    status, body = call(
        event(
            {"ingredient": "שמן", "quantity": 3, "unit": "כף", "recipe_title": "עוגה"},
            path="/substitute",
        )
    )
    assert status == 200
    assert body == {"options": [{"name": "טחינה", "quantity": 2.0, "unit": "כף", "note": "עם מים"}]}


@pytest.mark.parametrize(
    "payload",
    [
        {"ingredient": "שמן", "quantity": 0, "unit": "כף"},
        {"ingredient": "", "quantity": 1, "unit": "כף"},
        {"quantity": 1, "unit": "כף"},
    ],
)
def test_substitute_validates_input(payload):
    status, body = call(event(payload, path="/substitute"))
    assert status == 400 and body["error"]["code"] == "bad_request"


def test_nutrition_route(monkeypatch):
    from foodfolio.schemas import Nutrients, Nutrition

    zero = Nutrients(
        calories=0, protein_g=0, carbs_g=0, fat_g=0, fiber_g=0, sugar_g=0, sat_fat_g=0, sodium_mg=0
    )
    result = Nutrition(servings=2, total=zero, per_serving=zero)
    monkeypatch.setattr(handler, "nutrition", lambda request: result)
    status, body = call(
        event(
            {
                "recipe_title": "עוגה",
                "servings": 2,
                "ingredients": [{"name": "קמח", "quantity": 2, "unit": "כוס"}],
            },
            path="/nutrition",
        )
    )
    assert status == 200
    assert body == {"nutrition": result.model_dump()}
    assert set(body["nutrition"]) == {"servings", "total", "per_serving"}


@pytest.mark.parametrize(
    "payload",
    [
        {"servings": 2, "ingredients": []},
        {"servings": 0, "ingredients": [{"name": "קמח", "quantity": 1, "unit": "כוס"}]},
        {"servings": 2, "ingredients": [{"name": "קמח", "quantity": 0, "unit": "כוס"}]},
        {"servings": 2, "ingredients": [{"name": "קמח", "quantity": 1, "unit": "כוס"}] * 61},
        {"ingredients": [{"name": "קמח", "quantity": 1, "unit": "כוס"}]},
    ],
)
def test_nutrition_validates_input(payload):
    status, body = call(event(payload, path="/nutrition"))
    assert status == 400 and body["error"]["code"] == "bad_request"


def test_our_failure_hands_the_quota_back(monkeypatch):
    refunded = []
    monkeypatch.setattr(handler, "enforce_limits", lambda **kw: ("ip#a", "global#a"))
    monkeypatch.setattr(handler, "refund", lambda charge: refunded.append(charge))

    def model_down(request):
        raise upstream_error(refundable=True)

    monkeypatch.setattr(handler, "import_recipe", model_down)
    status, body = call(event({"type": "url", "url": "https://example.com/r"}))
    assert status == 502 and body["error"]["code"] == "upstream_error"
    assert refunded == [("ip#a", "global#a")]


@pytest.mark.parametrize(
    "error",
    [upstream_error(), ApiError(422, "not_a_recipe", "no"), RuntimeError("bug")],
)
def test_other_failures_keep_the_quota_spent(monkeypatch, error):
    monkeypatch.setattr(handler, "enforce_limits", lambda **kw: ("ip#a",))
    monkeypatch.setattr(handler, "refund", lambda charge: pytest.fail("must not refund"))

    def fail(request):
        raise error

    monkeypatch.setattr(handler, "import_recipe", fail)
    assert call(event({"type": "url", "url": "https://example.com/r"}))[0] >= 422


def test_a_rejected_request_is_not_refunded_twice(monkeypatch):
    monkeypatch.setattr(handler, "refund", lambda charge: pytest.fail("nothing was charged"))
    assert call(event({"type": "url"}))[0] == 400


def test_each_request_starts_its_time_budget(monkeypatch):
    seen = []
    monkeypatch.setattr(handler.budget, "start", lambda context: seen.append(context))
    handler.lambda_handler(event({"type": "url", "url": "https://example.com/r"}), "ctx")
    assert seen == ["ctx"]


@pytest.mark.parametrize(
    "url",
    [
        "http://[::1/recipe",
        "https://example.com:notaport/x",
        "http://[fe80::1%25eth0/",
        "https://[x]/",
    ],
)
def test_malformed_urls_are_a_400_not_a_crash(url):
    for kind in ({"type": "url", "url": url}, {"type": "html", "url": url, "html": "<p>" * 40}):
        status, body = call(event(kind))
        assert status == 400 and body["error"]["code"] == "bad_request"


def test_malformed_url_that_reaches_the_service_is_still_a_400(monkeypatch):
    """Even if validation were skipped, neither the route nor the log line may blow up."""
    from foodfolio import service
    from foodfolio.schemas import UrlImport

    request = UrlImport.model_construct(type="url", url="http://[::1/x", text=None, categories=[])
    assert service.source_host(request) is None
    monkeypatch.setattr(service.llm, "extract_recipe", lambda **kw: pytest.fail("no model call"))
    with pytest.raises(ApiError) as err:
        service.import_recipe(request)
    assert err.value.status == 400
