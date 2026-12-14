"""The import use case: input -> model -> validated recipe."""

import base64
import binascii
import math
import re
from concurrent.futures import ThreadPoolExecutor

from . import budget, llm, pdf
from .config import get_settings
from .errors import ApiError, bad_request, caption_needed, not_a_recipe, upstream_error
from .extract import page_to_model_input
from .fetch import fetch_html
from .schemas import (
    APP_UNIT,
    HtmlImport,
    ImageImport,
    ImportRequest,
    ModelRecipe,
    Nutrients,
    Nutrition,
    NutritionRequest,
    PdfImport,
    Recipe,
    Substitute,
    SubstituteRequest,
    TextImport,
    UrlImport,
    split_url,
)
from .social import caption_from_page, fetch_caption
from .social import platform as social_platform

MAX_INGREDIENTS = 80
MIN_SOCIAL_PAGE_CHARS = 25  # "Instagram" alone is a login wall or error page
MAX_STEPS = 60
MAX_TAGS = 5
MAX_MINUTES = 3 * 24 * 60  # a three-day ferment is the longest we believe
MAX_TAG_CHARS = 30
VEGETARIAN, VEGAN, GLUTEN_FREE, PARVE, MEAT, DAIRY = (
    "צמחוני",
    "טבעוני",
    "ללא גלוטן",
    "פרווה",
    "בשרי",
    "חלבי",
)
_MEAT_DEPT, _FISH_DEPT, _DAIRY_DEPT = "בשר ועוף", "דגים", "מוצרי חלב וביצים"
# Words for ingredients that contain gluten, unless the name says it is another grain or nut.
_GLUTEN = re.compile(
    r"קמח|פסטה|ספגטי|לחם|פיתה|חלה|בצק|פירורי|פרורי|בורגול|קוסקוס|סולת|שיבולת שועל|"
    r"רוטב סויה|בירה|טורטיה|לזניה|אטריות|עוגיות|קרקר|פתיבר|שעורה|שיפון|כוסמין|"
    r"\b(?:flour|pasta|bread|soy sauce|beer|couscous|bulgur|noodles)\b",
    re.IGNORECASE,
)
_GLUTEN_FREE_WORD = re.compile(
    r"ללא גלוטן|אורז|תירס|שקדים|חומוס|קוקוס|טפיוקה|תפוחי אדמה|עדשים|קינואה|כוסמת|"
    r"gluten[- ]free|rice|corn|almond|chickpea|coconut",
    re.IGNORECASE,
)
_STEP_NUMBER = re.compile(r"^\s*(?:\d+\s*[.)]|[-•*])\s*")


def import_recipe(request: ImportRequest) -> Recipe:
    settings = get_settings()
    if isinstance(request, UrlImport | HtmlImport):
        text = _link_text(request, settings.max_page_chars)
        raw = llm.extract_recipe(text=text, image_b64=None, categories=request.categories)
    elif isinstance(request, TextImport):
        raw = llm.extract_recipe(
            text=request.text[: settings.max_page_chars],
            image_b64=None,
            categories=request.categories,
        )
    else:
        raw = llm.extract_recipe(
            text=None, image_b64=_checked_images(request), categories=request.categories
        )
    return clean_recipe(raw, request.categories)


def _link_text(request: UrlImport | HtmlImport, limit: int) -> str:
    """Everything we can learn about a link, as one text for the model.

    Sources: the text the other app shared with the link, the post caption from
    Instagram's or TikTok's public preview endpoints, and the page itself. The
    page is always read too (as before captions were looked up), because a
    lookup can come back empty or partial; the model gets all of it.
    """
    shared = (request.text or "").replace(request.url, "").strip()
    social = social_platform(request.url)
    caption = ""
    html = ""
    if isinstance(request, HtmlImport):
        html = request.html
    else:
        # In parallel: both are network calls and the API has 30 s in total.
        with ThreadPoolExecutor(max_workers=2) as pool:
            lookup = budget.submit(pool, fetch_caption, request.url) if social else None
            page = budget.submit(pool, _fetch_page, request.url)
            caption = lookup.result() if lookup else ""
            try:
                html = page.result()
            except ApiError:
                # With text in hand we can still try; otherwise let the app
                # fall back to fetching the page on the phone.
                if not (shared or caption):
                    raise

    page_text = page_to_model_input(html, limit) if html else ""
    page_caption = caption_from_page(html, social) if html and social else ""
    if social and len(page_text.strip()) < MIN_SOCIAL_PAGE_CHARS:
        # A login wall or error page ("Instagram"): not worth a model call, and
        # the person should be asked for screenshots instead.
        page_text = ""

    parts = []
    for label, value in (
        ("Shared text", shared),
        ("Post caption", caption or page_caption),
        ("Page", page_text),
    ):
        value = value.strip()
        if value and not any(value in seen for _, seen in parts):
            parts.append((label, value))
    if not parts:
        if social:
            raise caption_needed()
        raise not_a_recipe()
    if len(parts) == 1 and parts[0][0] == "Page":
        return parts[0][1][:limit]
    return "\n\n".join(f"{label}:\n{value}" for label, value in parts)[:limit]


def _fetch_page(url: str) -> str:
    settings = get_settings()
    return fetch_html(url, timeout=settings.fetch_timeout_s, max_bytes=settings.fetch_max_bytes)


def import_pdf(request: PdfImport) -> list[Recipe]:
    """Recipes from a PDF: FoodFolio's own data blocks if present, else one via the model."""
    text = pdf.pdf_text(pdf.decode_pdf(request.pdf))
    embedded = pdf.embedded_recipes(text, request.categories)
    if embedded:
        return [Recipe(**recipe) for recipe in embedded]
    text = pdf.strip_blocks(text).strip()
    if len(text) < 20:
        raise not_a_recipe()  # a scanned PDF has no text layer; a photo import reads it
    raw = llm.extract_recipe(
        text=text[: get_settings().max_page_chars], image_b64=None, categories=request.categories
    )
    return [clean_recipe(raw, request.categories)]


def _checked_images(request: ImageImport) -> list[str]:
    """Every image must be valid base64, and together they share one size budget."""
    total = 0
    for image in request.all_images:
        try:
            total += len(base64.b64decode(image, validate=True))
        except (binascii.Error, ValueError) as exc:
            raise bad_request("The image is not valid base64.") from exc
    if total > get_settings().max_image_bytes:
        raise bad_request("The image is too large.")
    return request.all_images


def _clean_group(value) -> str | None:
    group = str(value or "").strip().strip(":").strip()[:40]
    return group or None


def _merge_duplicates(items) -> list[dict]:
    """One line per ingredient within a part of the dish: the same name and unit
    listed twice in one part become a single entry with the amounts added. The same
    ingredient in different parts (sugar for the dough and for the topping) stays
    separate, because the cook measures them separately."""
    merged: dict[tuple, dict] = {}
    for item in items:
        key = (item["name"], item["unit"], item["optional"], item["group"])
        if key in merged:
            merged[key]["quantity"] += item["quantity"]
            merged[key]["estimated"] = merged[key]["estimated"] or item["estimated"]
        else:
            merged[key] = dict(item)
    for item in merged.values():
        item["quantity"] = round(item["quantity"], 2)
    out = list(merged.values())
    # A single heading over the whole list ("מצרכים") is not a part of the dish.
    if len({item["group"] for item in out}) < 2:
        for item in out:
            item["group"] = None
    return out


def _clean_steps(raw_steps) -> tuple[list[str], list[str | None]]:
    """The steps and the part each one is in (an empty list when there are no parts)."""
    steps: list[str] = []
    groups: list[str | None] = []
    for raw in raw_steps:
        text = _STEP_NUMBER.sub("", raw.text).strip()
        if not text:
            continue
        # A step without a part, after one that has it, continues that part: the app shows
        # a heading over the steps under it, so nothing can come "after" the last part.
        previous = groups[-1] if groups else None
        steps.append(text)
        groups.append(_clean_group(raw.group) or previous)
    # One heading over all the steps ("אופן ההכנה") is not a part of the dish.
    return steps, groups if len(set(groups)) > 1 else []


def clean_recipe(raw: ModelRecipe, categories: list[str]) -> Recipe:
    """Enforce in code what a prompt can only ask for."""
    ingredients = _merge_duplicates(
        {
            "name": ing.name.strip()[:80],
            "quantity": ing.quantity if ing.quantity > 0 else 1.0,
            "unit": APP_UNIT.get(ing.unit, ing.unit),
            "department": ing.department,
            "estimated": ing.estimated or ing.quantity <= 0,
            "optional": ing.optional,
            "group": _clean_group(ing.group),
        }
        for ing in raw.ingredients[:MAX_INGREDIENTS]
        if ing.name.strip()
    )
    steps, step_groups = _clean_steps(raw.steps[:MAX_STEPS])
    if not raw.is_recipe or not raw.title.strip() or not ingredients or not steps:
        raise not_a_recipe()

    tags = list(dict.fromkeys(tag.strip().lstrip("#").strip()[:MAX_TAG_CHARS] for tag in raw.tags))
    tags = _supported_tags([tag for tag in tags if tag], ingredients)[:MAX_TAGS]
    minutes = raw.total_minutes
    return Recipe(
        title=raw.title.strip()[:120],
        servings=min(max(raw.servings, 1), 100),
        total_minutes=minutes if minutes and 0 < minutes <= MAX_MINUTES else None,
        ingredients=ingredients,
        steps=steps,
        step_groups=step_groups,
        tags=tags,
        fridge_days=raw.fridge_days
        if raw.fridge_days is not None and 0 <= raw.fridge_days <= 30
        else None,
        suggested_category=raw.suggested_category if raw.suggested_category in categories else None,
    )


def _supported_tags(tags: list[str], ingredients: list[dict]) -> list[str]:
    """Drop dietary tags the ingredient list contradicts.

    The prompt asks the model to use these tags only when the list supports them, but a
    model slip ("טבעוני" on a cheese cake) would mislead a person who filters by it, so
    the checkable ones are enforced here from the ingredients' departments and names.
    Tags that are free-form (מהיר, שבת, ...) are untouched.
    """
    departments = {item["department"] for item in ingredients}
    has_meat, has_fish = _MEAT_DEPT in departments, _FISH_DEPT in departments
    has_dairy = _DAIRY_DEPT in departments
    has_gluten = any(
        _GLUTEN.search(item["name"]) and not _GLUTEN_FREE_WORD.search(item["name"])
        for item in ingredients
    )
    banned: set[str] = set()
    if has_meat:
        banned |= {VEGETARIAN, VEGAN, PARVE, DAIRY}
    if has_fish:
        banned |= {VEGETARIAN, VEGAN}
    if has_dairy:
        banned |= {VEGAN}
    if has_gluten:
        banned.add(GLUTEN_FREE)
    if not has_meat:
        banned.add(MEAT)  # "meat" needs a meat or poultry ingredient to stand on
    if not has_dairy:
        banned.add(DAIRY)
    return [tag for tag in tags if tag not in banned]


def source_host(request: ImportRequest) -> str | None:
    """Host only, for logging; never the full URL or its query string."""
    if not isinstance(request, UrlImport | HtmlImport):
        return None
    try:
        return split_url(request.url).hostname
    except ValueError:  # logging must never be what fails the request
        return None


MAX_SUBSTITUTES = 3


def substitute(request: SubstituteRequest) -> list[Substitute]:
    """Up to three cleaned-up substitutes for one ingredient."""
    raw = llm.suggest_substitutes(request)
    original = request.ingredient.strip()
    seen = set()
    options = []
    for option in raw.options:
        name = option.name.strip()[:80]
        if not name or name == original or name in seen or option.quantity <= 0:
            continue
        seen.add(name)
        options.append(
            Substitute(
                name=name,
                quantity=round(option.quantity, 2),
                unit=APP_UNIT.get(option.unit, option.unit),
                note=option.note.strip()[:200],
            )
        )
    return options[:MAX_SUBSTITUTES]


MAX_ITEM_CALORIES = 20_000  # more than this for one ingredient is a model slip
_NUTRIENT_FIELDS = ("calories", "protein_g", "carbs_g", "fat_g", "fiber_g", "sugar_g", "sat_fat_g")


def _value(raw) -> float:
    """A usable amount: non-finite or negative counts as 0."""
    return raw if math.isfinite(raw) and raw > 0 else 0.0


def _nutrients(sums: dict[str, float], divisor: int = 1) -> Nutrients:
    def one(field: str) -> float:
        return sums[field] / divisor

    return Nutrients(
        calories=round(one("calories")),
        sodium_mg=round(one("sodium_mg")),
        **{f: round(one(f), 1) for f in _NUTRIENT_FIELDS if f != "calories"},
    )


def nutrition(request: NutritionRequest) -> Nutrition:
    """Total and per-serving nutrition: the model estimates items, code does the sums."""
    raw = llm.estimate_nutrition(request)
    # One item per ingredient is the contract. Fewer would quietly under-count the
    # recipe (a shorter total that looks plausible), so that is a failed estimate;
    # extra items are a model slip and are ignored below.
    if len(raw.items) < len(request.ingredients):
        raise upstream_error()
    fields = (*_NUTRIENT_FIELDS, "sodium_mg")
    sums = dict.fromkeys(fields, 0.0)
    # one item per input ingredient; extra items would be a model slip
    for item in raw.items[: len(request.ingredients)]:
        for field in fields:
            value = _value(getattr(item, field))
            if field == "calories" and value > MAX_ITEM_CALORIES:
                value = 0.0
            sums[field] += value
    return Nutrition(
        servings=request.servings,
        total=_nutrients(sums),
        per_serving=_nutrients(sums, request.servings),
    )
