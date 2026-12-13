"""Daily usage caps, enforced before any paid model call.

Three independent counters per UTC day:
  * per install id  - stops one app instance from looping;
  * per source IP   - the real brake, because an install id is trivially forged;
  * global          - a hard ceiling on daily spend whatever an attacker does.

Each check is one atomic DynamoDB update, so there is no read-then-write race.
"""

import logging
import time
from datetime import UTC, datetime

from .config import get_settings
from .errors import rate_limited

log = logging.getLogger(__name__)

_TTL_SECONDS = 2 * 24 * 3600


def _table():
    import boto3  # lazy: tests inject a fake instead

    return boto3.resource("dynamodb").Table(get_settings().rate_table)


def _consume(table, key: str, limit: int) -> None:
    """Add one to `key`'s counter unless it already reached `limit`."""
    from botocore.exceptions import ClientError

    try:
        table.update_item(
            Key={"pk": key},
            UpdateExpression="ADD #n :one SET #ttl = :ttl",
            ConditionExpression="attribute_not_exists(#n) OR #n < :limit",
            ExpressionAttributeNames={"#n": "n", "#ttl": "ttl"},
            ExpressionAttributeValues={
                ":one": 1,
                ":limit": limit,
                ":ttl": int(time.time()) + _TTL_SECONDS,
            },
        )
    except ClientError as exc:
        if exc.response["Error"]["Code"] == "ConditionalCheckFailedException":
            raise rate_limited() from exc
        raise


def _give_back(table, key: str) -> None:
    """Take one off `key`'s counter (never below zero)."""
    table.update_item(
        Key={"pk": key},
        UpdateExpression="ADD #n :minus_one",
        ConditionExpression="attribute_exists(#n) AND #n > :zero",
        ExpressionAttributeNames={"#n": "n"},
        ExpressionAttributeValues={":minus_one": -1, ":zero": 0},
    )


def refund(charge: tuple[str, ...] | None, table=None) -> None:
    """Return what `enforce_limits` took, e.g. when our own model call failed.

    Best effort and never raises: a failed refund only costs the person one
    import, and must not turn a clean error answer into a crash. Each counter is
    decremented atomically and only while above zero, so a refund can never push
    a counter below what other requests have really used.
    """
    if not charge:
        return
    try:
        table = table or _table()
    except Exception:
        log.warning("quota refund skipped: no table")
        return
    for key in charge:
        try:
            _give_back(table, key)
        except Exception as exc:
            log.warning("quota refund failed: %s", type(exc).__name__)


def enforce_limits(*, install_id: str, source_ip: str, table=None) -> tuple[str, ...]:
    """Raise `rate_limited` if any daily cap is exhausted.

    Returns the counters it incremented (hand them to `refund`). A request that is
    turned away is not counted: whatever it had already taken is given back.
    No-op without a table (local dev).
    """
    settings = get_settings()
    if not settings.rate_table and table is None:
        return ()
    table = table or _table()
    day = datetime.now(UTC).strftime("%Y-%m-%d")
    wanted = (
        (f"ip#{source_ip}#{day}", settings.limit_per_ip),
        (f"install#{install_id}#{day}", settings.limit_per_install),
        (f"global#{day}", settings.limit_global),
    )
    taken: list[str] = []
    try:
        for key, limit in wanted:
            _consume(table, key, limit)
            taken.append(key)
    except Exception:
        refund(tuple(taken), table)
        raise
    return tuple(taken)
