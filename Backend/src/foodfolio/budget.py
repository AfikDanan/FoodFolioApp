"""How much of the Lambda's time one request has left.

The function times out at 27 s (template.yaml) and API Gateway cuts the
connection at 30 s, so every slow step (page fetch, model call, retry) must
fit in what is left rather than assume a whole budget of its own.
"""

import math
import time
from concurrent.futures import Executor, Future
from contextvars import ContextVar, copy_context

LAMBDA_TIMEOUT_S = 27.0  # keep in step with Timeout in template.yaml
RESERVE_S = 2.0  # for building and returning the response

_deadline: ContextVar[float | None] = ContextVar("request_deadline", default=None)


def start(context=None) -> None:
    """Begin the clock for one request. `context` is the Lambda context, if any."""
    total = LAMBDA_TIMEOUT_S
    remaining_ms = getattr(context, "get_remaining_time_in_millis", None)
    if callable(remaining_ms):
        total = min(total, remaining_ms() / 1000)
    _deadline.set(time.monotonic() + total - RESERVE_S)


def remaining() -> float:
    """Seconds left for work; infinite when no request is being timed (tests, scripts)."""
    deadline = _deadline.get()
    return math.inf if deadline is None else deadline - time.monotonic()


def submit(pool: Executor, work, *args) -> Future:
    """`pool.submit` that keeps the request's clock: a worker thread does not inherit it."""
    return pool.submit(copy_context().run, work, *args)
