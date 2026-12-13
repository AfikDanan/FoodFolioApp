"""The single place that talks to the language model."""

import logging
import time
from functools import lru_cache

from openai import (
    APIConnectionError,
    APIError,
    APIStatusError,
    InternalServerError,
    OpenAI,
    RateLimitError,
)
from pydantic import BaseModel

from . import budget
from .config import get_api_key, get_settings
from .errors import upstream_error
from .prompts import (
    NUTRITION_PROMPT,
    SUBSTITUTE_PROMPT,
    SYSTEM_PROMPT,
    build_nutrition_text,
    build_substitute_text,
    build_user_text,
)
from .schemas import (
    ModelNutrition,
    ModelRecipe,
    ModelSubstitutes,
    NutritionRequest,
    SubstituteRequest,
)

log = logging.getLogger(__name__)

MAX_OUTPUT_TOKENS = 4000  # a long recipe is ~1.5k; this caps runaway cost
SUBSTITUTE_MAX_OUTPUT_TOKENS = 800
# One nutrition item is a name plus nine numbers (~90 tokens), and reasoning tokens
# count against the same cap, so the budget grows with the ingredient list.
NUTRITION_BASE_TOKENS = 1000
NUTRITION_TOKENS_PER_ITEM = 130
NUTRITION_MAX_OUTPUT_TOKENS = 9000  # 60 ingredients, the most the API accepts

CALL_TIMEOUT_S = 18.0  # one attempt, at most
MIN_ATTEMPT_S = 5.0  # a model call with less time left than this is not worth starting
RETRY_PAUSE_S = 0.5
MAX_ATTEMPTS = 2
# Failures that say nothing about the person's input; a second try may well work.
_RETRYABLE = (APIConnectionError, InternalServerError, RateLimitError)


@lru_cache(maxsize=1)
def _client() -> OpenAI:
    settings = get_settings()
    # No SDK retries: they would add up to more than the Lambda has. `_parse` retries
    # itself, and only while the request's time budget allows another attempt.
    return OpenAI(
        api_key=get_api_key(),
        base_url=settings.llm_base_url,
        timeout=CALL_TIMEOUT_S,
        max_retries=0,
    )


def _our_fault(exc: APIError) -> bool:
    """True when the failure is the provider's or ours, not caused by the person's input."""
    if isinstance(exc, _RETRYABLE):
        return True
    return isinstance(exc, APIStatusError) and exc.status_code in (401, 403, 408)


def _parse(*, instructions: str, content: list, schema: type[BaseModel], max_tokens: int):
    """One structured-output call; any provider failure becomes an `upstream_error`.

    The whole call, retry included, fits in the request's time budget. When the failure
    is not the person's doing, the error is marked refundable so the quota is given back.
    """
    settings = get_settings()
    options = {}
    if settings.llm_service_tier:
        options["service_tier"] = settings.llm_service_tier
    for attempt in range(1, MAX_ATTEMPTS + 1):
        left = budget.remaining()
        if left < MIN_ATTEMPT_S:
            log.warning("no time left for a model call (%.1f s)", max(left, 0))
            raise upstream_error(refundable=True)
        try:
            response = _client().responses.parse(
                model=settings.llm_model,
                instructions=instructions,
                input=[{"role": "user", "content": content}],
                text_format=schema,
                reasoning={"effort": settings.llm_reasoning_effort},
                max_output_tokens=max_tokens,
                store=False,  # do not retain user content at the provider
                timeout=min(CALL_TIMEOUT_S, left),
                **options,
            )
            break
        except APIError as exc:
            log.warning(
                "model call failed (attempt %d): %s %s",
                attempt,
                type(exc).__name__,
                getattr(exc, "message", ""),
            )
            if isinstance(exc, _RETRYABLE) and attempt < MAX_ATTEMPTS:
                time.sleep(RETRY_PAUSE_S)
                continue
            raise upstream_error(refundable=_our_fault(exc)) from exc

    usage = response.usage
    if usage:
        log.info("tokens in=%s out=%s", usage.input_tokens, usage.output_tokens)
    if response.output_parsed is None:  # refusal or truncated output: a call we paid for
        raise upstream_error()
    return response.output_parsed


def extract_recipe(
    *, text: str | None, image_b64: str | list[str] | None, categories: list[str]
) -> ModelRecipe:
    """Ask the model for a structured recipe from page text or photos."""
    images = [image_b64] if isinstance(image_b64, str) else list(image_b64 or [])
    content = [
        {
            "type": "input_text",
            "text": build_user_text(content=text, categories=categories, photos=len(images)),
        }
    ]
    for image in images:
        content.append(
            {
                "type": "input_image",
                "image_url": f"data:image/jpeg;base64,{image}",
                "detail": "high",
            }
        )
    return _parse(
        instructions=SYSTEM_PROMPT,
        content=content,
        schema=ModelRecipe,
        max_tokens=MAX_OUTPUT_TOKENS,
    )


def suggest_substitutes(request: SubstituteRequest) -> ModelSubstitutes:
    """Up to three substitutes for one ingredient, sized for this recipe."""
    return _parse(
        instructions=SUBSTITUTE_PROMPT,
        content=[{"type": "input_text", "text": build_substitute_text(request)}],
        schema=ModelSubstitutes,
        max_tokens=SUBSTITUTE_MAX_OUTPUT_TOKENS,
    )


def nutrition_token_budget(items: int) -> int:
    wanted = NUTRITION_BASE_TOKENS + NUTRITION_TOKENS_PER_ITEM * items
    return min(wanted, NUTRITION_MAX_OUTPUT_TOKENS)


def estimate_nutrition(request: NutritionRequest) -> ModelNutrition:
    """Edible grams and nutrients per ingredient; the service sums them."""
    return _parse(
        instructions=NUTRITION_PROMPT,
        content=[{"type": "input_text", "text": build_nutrition_text(request)}],
        schema=ModelNutrition,
        max_tokens=nutrition_token_budget(len(request.ingredients)),
    )
