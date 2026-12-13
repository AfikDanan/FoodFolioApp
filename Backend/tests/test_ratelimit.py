import pytest
from botocore.exceptions import ClientError

from foodfolio import ratelimit
from foodfolio.errors import ApiError


class FakeTable:
    """Mimics the conditional ADD used by `_consume`."""

    def __init__(self):
        self.counts = {}

    def update_item(self, Key, ExpressionAttributeValues, **kwargs):
        key = Key["pk"]
        if ":minus_one" in ExpressionAttributeValues:  # a refund
            if self.counts.get(key, 0) <= 0:
                raise ClientError(
                    {"Error": {"Code": "ConditionalCheckFailedException"}}, "UpdateItem"
                )
            self.counts[key] -= 1
            return
        limit = ExpressionAttributeValues[":limit"]
        if self.counts.get(key, 0) >= limit:
            raise ClientError({"Error": {"Code": "ConditionalCheckFailedException"}}, "UpdateItem")
        self.counts[key] = self.counts.get(key, 0) + 1


@pytest.fixture(autouse=True)
def small_limits(monkeypatch):
    monkeypatch.setenv("LIMIT_PER_INSTALL", "2")
    monkeypatch.setenv("LIMIT_PER_IP", "3")
    monkeypatch.setenv("LIMIT_GLOBAL", "100")
    ratelimit.get_settings.cache_clear()
    yield
    ratelimit.get_settings.cache_clear()


def test_install_limit_blocks_third_call():
    table = FakeTable()
    for _ in range(2):
        ratelimit.enforce_limits(install_id="a" * 10, source_ip="1.1.1.1", table=table)
    with pytest.raises(ApiError) as err:
        ratelimit.enforce_limits(install_id="a" * 10, source_ip="1.1.1.1", table=table)
    assert err.value.status == 429


def test_rotating_install_ids_does_not_escape_the_ip_limit():
    table = FakeTable()
    for i in range(3):
        ratelimit.enforce_limits(install_id=f"install-{i:04d}", source_ip="9.9.9.9", table=table)
    with pytest.raises(ApiError):
        ratelimit.enforce_limits(install_id="install-9999", source_ip="9.9.9.9", table=table)


def test_global_ceiling(monkeypatch):
    monkeypatch.setenv("LIMIT_GLOBAL", "2")
    ratelimit.get_settings.cache_clear()
    table = FakeTable()
    ratelimit.enforce_limits(install_id="install-0001", source_ip="1.1.1.1", table=table)
    ratelimit.enforce_limits(install_id="install-0002", source_ip="2.2.2.2", table=table)
    with pytest.raises(ApiError):
        ratelimit.enforce_limits(install_id="install-0003", source_ip="3.3.3.3", table=table)


def test_no_table_means_no_limit_for_local_dev(monkeypatch):
    monkeypatch.delenv("RATE_TABLE", raising=False)
    ratelimit.get_settings.cache_clear()
    ratelimit.enforce_limits(install_id="install-0001", source_ip="1.1.1.1")


def test_enforce_returns_what_it_took_and_refund_gives_it_back():
    table = FakeTable()
    charge = ratelimit.enforce_limits(install_id="install-0001", source_ip="1.1.1.1", table=table)
    assert len(charge) == 3 and all(table.counts[key] == 1 for key in charge)
    ratelimit.refund(charge, table)
    assert all(table.counts[key] == 0 for key in charge)


def test_a_refunded_call_frees_the_slot_for_another():
    table = FakeTable()
    kwargs = dict(install_id="a" * 10, source_ip="1.1.1.1", table=table)
    ratelimit.refund(ratelimit.enforce_limits(**kwargs), table)
    ratelimit.refund(ratelimit.enforce_limits(**kwargs), table)
    for _ in range(2):  # the limit is 2 per install, and the refunds used none of it
        ratelimit.enforce_limits(**kwargs)
    with pytest.raises(ApiError):
        ratelimit.enforce_limits(**kwargs)


def test_refund_never_goes_below_zero_and_never_raises():
    table = FakeTable()
    ratelimit.refund(("install#x#2026-01-01", "ip#y#2026-01-01"), table)  # nothing to give back
    assert table.counts == {}
    ratelimit.refund(None, table)
    ratelimit.refund((), table)

    class Broken:
        def update_item(self, **kwargs):
            raise RuntimeError("dynamodb is down")

    ratelimit.refund(("a", "b"), Broken())  # best effort: swallowed


def test_a_turned_away_request_does_not_stay_counted():
    table = FakeTable()
    for i in range(2):
        ratelimit.enforce_limits(install_id="a" * 10, source_ip=f"1.1.1.{i}", table=table)
    with pytest.raises(ApiError):  # install cap reached after the IP counter was already taken
        ratelimit.enforce_limits(install_id="a" * 10, source_ip="9.9.9.9", table=table)
    assert next(v for k, v in table.counts.items() if k.startswith("ip#9.9.9.9")) == 0
