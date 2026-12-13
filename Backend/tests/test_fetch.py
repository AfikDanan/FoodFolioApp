import socket

import pytest
import requests

from foodfolio import fetch
from foodfolio.errors import ApiError


def resolves_to(monkeypatch, *ips):
    monkeypatch.setattr(
        fetch.socket,
        "getaddrinfo",
        lambda host, port: [(socket.AF_INET, 0, 0, "", (ip, port)) for ip in ips],
    )


@pytest.mark.parametrize(
    "url",
    [
        "file:///etc/passwd",
        "ftp://example.com/x",
        "http://user:pw@example.com/",
        "https://example.com:8443/",
        "http:///nohost",
    ],
)
def test_rejects_unsafe_urls(url, monkeypatch):
    resolves_to(monkeypatch, "93.184.216.34")
    with pytest.raises(ApiError) as err:
        fetch.check_public_url(url)
    assert err.value.status == 400


@pytest.mark.parametrize(
    "ip",
    ["127.0.0.1", "10.0.0.5", "192.168.1.1", "169.254.169.254", "::1", "172.16.0.9", "100.64.0.1"],
)
def test_rejects_non_public_addresses(ip, monkeypatch):
    resolves_to(monkeypatch, ip)
    with pytest.raises(ApiError):
        fetch.check_public_url("https://evil.example/")


def test_rejects_when_any_address_is_private(monkeypatch):
    resolves_to(monkeypatch, "93.184.216.34", "10.0.0.1")  # DNS rebinding style mix
    with pytest.raises(ApiError):
        fetch.check_public_url("https://evil.example/")


def test_accepts_public_address(monkeypatch):
    resolves_to(monkeypatch, "93.184.216.34")
    fetch.check_public_url("https://example.com/recipe")


def test_unresolvable_host_is_a_fetch_error(monkeypatch):
    def boom(host, port):
        raise socket.gaierror

    monkeypatch.setattr(fetch.socket, "getaddrinfo", boom)
    with pytest.raises(ApiError) as err:
        fetch.check_public_url("https://nope.invalid/")
    assert err.value.code == "fetch_failed"


class FakeResponse:
    def __init__(self, status=200, headers=None, body=b"<html>ok</html>"):
        self.status_code = status
        self.headers = headers or {"Content-Type": "text/html; charset=utf-8"}
        self.encoding = "utf-8"
        self._body = body

    @property
    def is_redirect(self):
        return self.status_code in (301, 302) and "Location" in self.headers

    def iter_content(self, chunk_size):
        yield self._body

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False


def fake_session(monkeypatch, responses):
    calls = []

    class Session:
        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def mount(self, prefix, adapter):
            pass

        def get(self, url, **kwargs):
            calls.append((url, kwargs))
            return responses.pop(0)

    monkeypatch.setattr(fetch.requests, "Session", Session)
    return calls


def test_follows_redirect_and_revalidates_each_hop(monkeypatch):
    resolves_to(monkeypatch, "93.184.216.34")
    calls = fake_session(
        monkeypatch, [FakeResponse(302, {"Location": "/final"}), FakeResponse(body="שלום".encode())]
    )
    assert fetch.fetch_html("https://example.com/a", timeout=5, max_bytes=1000) == "שלום"
    assert [c[0] for c in calls] == ["https://example.com/a", "https://example.com/final"]
    assert all(c[1]["allow_redirects"] is False for c in calls)


def test_redirect_to_private_address_is_blocked(monkeypatch):
    answers = iter([["93.184.216.34"], ["127.0.0.1"]])
    monkeypatch.setattr(
        fetch.socket,
        "getaddrinfo",
        lambda h, p: [(socket.AF_INET, 0, 0, "", (next(answers)[0], p))],
    )
    fake_session(monkeypatch, [FakeResponse(302, {"Location": "http://localhost/admin"})])
    with pytest.raises(ApiError) as err:
        fetch.fetch_html("https://example.com/a", timeout=5, max_bytes=1000)
    assert err.value.status == 400


def test_rejects_non_html_and_oversize(monkeypatch):
    resolves_to(monkeypatch, "93.184.216.34")
    fake_session(monkeypatch, [FakeResponse(headers={"Content-Type": "application/pdf"})])
    with pytest.raises(ApiError):
        fetch.fetch_html("https://example.com/a", timeout=5, max_bytes=1000)
    fake_session(monkeypatch, [FakeResponse(body=b"x" * 2000)])
    with pytest.raises(ApiError) as err:
        fetch.fetch_html("https://example.com/a", timeout=5, max_bytes=1000)
    assert err.value.code == "fetch_failed"


def test_http_error_status(monkeypatch):
    resolves_to(monkeypatch, "93.184.216.34")
    fake_session(monkeypatch, [FakeResponse(status=404)])
    with pytest.raises(ApiError) as err:
        fetch.fetch_html("https://example.com/a", timeout=5, max_bytes=1000)
    assert err.value.code == "fetch_failed"


def test_fetch_json_parses_and_checks_type(monkeypatch):
    resolves_to(monkeypatch, "93.184.216.34")
    fake_session(
        monkeypatch,
        [FakeResponse(headers={"Content-Type": "application/json"}, body=b'{"title": "x"}')],
    )
    assert fetch.fetch_json("https://example.com/o", timeout=5, max_bytes=1000) == {"title": "x"}
    fake_session(monkeypatch, [FakeResponse()])
    with pytest.raises(ApiError):
        fetch.fetch_json("https://example.com/o", timeout=5, max_bytes=1000)


def test_resolve_url_follows_redirects_and_revalidates(monkeypatch):
    resolves_to(monkeypatch, "93.184.216.34")
    calls = fake_session(
        monkeypatch,
        [FakeResponse(301, {"Location": "https://www.example.com/v/1?x=1"}), FakeResponse()],
    )
    assert (
        fetch.resolve_url("https://s.example.com/a", timeout=5) == "https://www.example.com/v/1?x=1"
    )
    assert len(calls) == 2


def test_resolve_url_blocks_private_hops(monkeypatch):
    answers = iter([["93.184.216.34"], ["10.0.0.1"]])
    monkeypatch.setattr(
        fetch.socket,
        "getaddrinfo",
        lambda h, p: [(socket.AF_INET, 0, 0, "", (next(answers)[0], p))],
    )
    fake_session(monkeypatch, [FakeResponse(302, {"Location": "http://intranet/"})])
    with pytest.raises(ApiError):
        fetch.resolve_url("https://s.example.com/a", timeout=5)


# --- reading and decoding the body -------------------------------------------

HEBREW = "מתכון לעוגת שוקולד"


def test_hebrew_without_charset_header_is_utf8_not_latin1(monkeypatch):
    resolves_to(monkeypatch, "93.184.216.34")
    response = FakeResponse(headers={"Content-Type": "text/html"}, body=HEBREW.encode("utf-8"))
    response.encoding = "ISO-8859-1"  # what requests guesses for text/* without a charset
    fake_session(monkeypatch, [response])
    assert fetch.fetch_html("https://example.com/a", timeout=5, max_bytes=1000) == HEBREW


def test_old_hebrew_page_without_any_declaration_falls_back_to_windows_1255():
    assert fetch.decode_body(HEBREW.encode("windows-1255"), "text/html") == HEBREW


def test_charset_comes_from_header_then_meta_then_utf8():
    cp1255 = HEBREW.encode("windows-1255")
    assert fetch.decode_body(cp1255, "text/html; charset=windows-1255") == HEBREW
    assert fetch.decode_body(cp1255, 'text/html; charset="Windows-1255"') == HEBREW
    meta = b'<html><head><meta http-equiv="Content-Type" content="text/html; charset=windows-1255">'
    assert fetch.decode_body(meta + cp1255, "text/html").endswith(HEBREW)
    assert fetch.decode_body(b'<meta charset="windows-1255">' + cp1255, "").endswith(HEBREW)
    # the header wins over a contradicting <meta>
    both = b'<meta charset="iso-8859-1">' + HEBREW.encode()
    assert fetch.decode_body(both, "text/html; charset=utf-8").endswith(HEBREW)


def test_unknown_charset_names_are_ignored_and_bom_is_stripped():
    assert fetch.decode_body(HEBREW.encode(), "text/html; charset=bogus-9") == HEBREW
    assert fetch.decode_body(b"\xef\xbb\xbf" + HEBREW.encode(), "text/html") == HEBREW


@pytest.mark.parametrize(
    "error",
    [requests.ConnectionError("reset"), requests.exceptions.ChunkedEncodingError(), TimeoutError()],
)
def test_errors_while_reading_the_body_are_fetch_errors(monkeypatch, error):
    resolves_to(monkeypatch, "93.184.216.34")

    class Broken(FakeResponse):
        def iter_content(self, chunk_size):
            yield b"<html>"
            raise error

    fake_session(monkeypatch, [Broken()])
    with pytest.raises(ApiError) as err:
        fetch.fetch_html("https://example.com/a", timeout=5, max_bytes=1000)
    assert err.value.code == "fetch_failed"


# --- DNS rebinding -----------------------------------------------------------


def test_each_hop_resolves_once_and_connects_to_what_it_checked(monkeypatch):
    """A second lookup could answer 127.0.0.1; there must not be one."""
    lookups, pinned = [], []

    def getaddrinfo(host, port):
        lookups.append(host)
        ip = "93.184.216.34" if len(lookups) == 1 else "127.0.0.1"
        return [(socket.AF_INET, 0, 0, "", (ip, port))]

    monkeypatch.setattr(fetch.socket, "getaddrinfo", getaddrinfo)
    real = fetch._pinned_adapter

    def spy(addresses):
        pinned.append(addresses)
        return real(addresses)

    monkeypatch.setattr(fetch, "_pinned_adapter", spy)
    fake_session(monkeypatch, [FakeResponse()])
    fetch.fetch_html("https://rebind.example/a", timeout=5, max_bytes=1000)
    assert lookups == ["rebind.example"] and pinned == [["93.184.216.34"]]


def _serve_once():
    import http.server
    import threading

    seen = {}

    class Handler(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            seen["host"] = self.headers["Host"]
            body = b"pinned"
            self.send_response(200)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *args):
            pass

    server = http.server.HTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.handle_request, daemon=True).start()
    return server, seen


def test_pinned_adapter_connects_to_the_pinned_ip_and_keeps_the_host_name():
    server, seen = _serve_once()
    try:
        with requests.Session() as session:
            session.trust_env = False
            adapter = fetch._pinned_adapter(["127.0.0.1"])
            session.mount("http://", adapter)
            # "rebind.example" does not resolve at all: only the pin can make this work
            url = f"http://rebind.example:{server.server_port}/x"
            assert session.get(url, timeout=5).text == "pinned"
        assert seen["host"] == f"rebind.example:{server.server_port}"
    finally:
        server.server_close()


def test_pinned_adapter_tries_the_next_address_when_one_is_unreachable():
    server, _ = _serve_once()
    try:
        with requests.Session() as session:
            session.trust_env = False
            # nothing listens on ::1 here, so the first address is refused at once
            session.mount("http://", fetch._pinned_adapter(["::1", "127.0.0.1"]))
            url = f"http://rebind.example:{server.server_port}/x"
            assert session.get(url, timeout=5).status_code == 200
    finally:
        server.server_close()


def test_pinned_connection_keeps_the_host_name_for_tls():
    adapter = fetch._pinned_adapter(["93.184.216.34"])
    pool = adapter.poolmanager.connection_from_url("https://example.com/")
    connection = pool._new_conn()
    assert connection.host == "example.com"  # SNI and certificate checks use this


# --- hostile declarations and slow sites --------------------------------------


@pytest.mark.parametrize("name", ["hex", "zlib", "punycode", "idna", "unicode_escape", "utf-7"])
def test_a_page_cannot_pick_a_codec_that_is_not_a_page_charset(name):
    assert fetch.decode_body(HEBREW.encode(), f"text/html; charset={name}") == HEBREW


def test_a_dripping_site_stops_while_there_is_time_for_the_model(monkeypatch):
    resolves_to(monkeypatch, "93.184.216.34")
    left = iter([20.0, 20.0, 5.0])
    monkeypatch.setattr(fetch.budget, "remaining", lambda: next(left))

    class Dripping(FakeResponse):
        def iter_content(self, chunk_size):
            while True:
                yield b"x"

    fake_session(monkeypatch, [Dripping()])
    with pytest.raises(ApiError) as err:
        fetch.fetch_html("https://example.com/a", timeout=5, max_bytes=1000)
    assert err.value.code == "fetch_failed"


def test_one_slow_read_leaves_the_model_its_time(monkeypatch):
    resolves_to(monkeypatch, "93.184.216.34")
    monkeypatch.setattr(fetch.budget, "remaining", lambda: 9.0)
    calls = fake_session(monkeypatch, [FakeResponse()])
    fetch.fetch_html("https://example.com/a", timeout=8, max_bytes=1000)
    assert calls[0][1]["timeout"] == pytest.approx(9.0 - fetch.MODEL_RESERVE_S)


def test_the_connect_timeout_is_shared_by_the_pinned_addresses(monkeypatch):
    waited = []

    def unreachable(address, timeout, **kwargs):
        waited.append(timeout)
        raise TimeoutError

    monkeypatch.setattr(fetch, "create_connection", unreachable)
    with requests.Session() as session:
        session.mount("http://", fetch._pinned_adapter(["1.1.1.1", "1.0.0.1"]))
        with pytest.raises(requests.ConnectTimeout):
            session.get("http://slow.example/", timeout=4)
    assert waited == [2.0, 2.0]
