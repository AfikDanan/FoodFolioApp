"""Fetch a web page on behalf of a user, without becoming an SSRF proxy.

The URL is user-controlled, so every hop (including redirects) must resolve
only to public internet addresses on the standard web ports. This blocks the
Lambda runtime API on 127.0.0.1:9001, link-local metadata endpoints and any
private network.

The addresses that were checked are the addresses that are connected to: each hop
resolves the host once, validates every answer, and then pins the connection to
those IPs (DNS rebinding cannot swap them in between). TLS still verifies the
certificate against the original host name.
"""

import codecs
import ipaddress
import json
import re
import socket
from urllib.parse import urljoin

import requests
from requests.adapters import HTTPAdapter
from urllib3.connection import HTTPConnection, HTTPSConnection
from urllib3.connectionpool import HTTPConnectionPool, HTTPSConnectionPool
from urllib3.exceptions import ConnectTimeoutError, NewConnectionError
from urllib3.util.connection import create_connection

from . import budget
from .errors import bad_request, fetch_failed
from .schemas import split_url

ALLOWED_PORTS = {80, 443}
MAX_REDIRECTS = 4
MAX_PINNED_ADDRESSES = 4
MIN_READ_S = 0.5
MODEL_RESERVE_S = 6.0  # the fetch stops when only this much is left, so the model call still fits
MAX_META_BYTES = 4096  # how far into the page a <meta charset> may sit
USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/130.0 Safari/537.36"
)
_HEADERS = {"User-Agent": USER_AGENT, "Accept-Language": "he,en;q=0.8"}


def check_public_url(url: str) -> list[str]:
    """Raise unless `url` is an http(s) URL pointing at public addresses only.

    Returns the vetted addresses, in the resolver's order, so the caller can
    connect to exactly those and not resolve the name a second time.
    """
    try:
        parts = split_url(url)
    except ValueError as exc:  # "http://[::1", "http://host:abc/"
        raise bad_request("The link is not valid.") from exc
    if parts.scheme not in ("http", "https") or not parts.hostname:
        raise bad_request("Only http(s) links are supported.")
    if parts.username or parts.password:
        raise bad_request("Links with credentials are not supported.")
    port = parts.port or (443 if parts.scheme == "https" else 80)
    if port not in ALLOWED_PORTS:
        raise bad_request("Unsupported port.")
    try:
        found = socket.getaddrinfo(parts.hostname, port)
    except (socket.gaierror, UnicodeError) as exc:  # unknown name, or a label IDNA rejects
        raise fetch_failed("The site could not be found.") from exc
    addresses = list(dict.fromkeys(info[4][0] for info in found))
    if not addresses or not all(_is_public(a) for a in addresses):
        raise bad_request("This address is not allowed.")
    return addresses


def _is_public(address: str) -> bool:
    try:
        return ipaddress.ip_address(address.split("%")[0]).is_global
    except ValueError:
        return False


def _pinned_adapter(addresses: list[str]) -> HTTPAdapter:
    """An adapter whose connections go to `addresses` (tried in order), never to DNS.

    Only the socket is pinned: the connection keeps the URL's host name for the
    Host header, TLS SNI and certificate verification.
    """
    pinned = tuple(addresses[:MAX_PINNED_ADDRESSES])

    class _Pinned:
        def _new_conn(self):
            error: OSError | None = None
            timeout = self.timeout
            if isinstance(timeout, int | float):  # shared by the addresses, not one timeout each
                timeout = timeout / len(pinned)
            for address in pinned:
                try:
                    return create_connection(
                        (address, self.port),
                        timeout,
                        source_address=self.source_address,
                        socket_options=self.socket_options,
                    )
                except OSError as exc:  # includes timeouts: try the next address
                    error = exc
            if isinstance(error, TimeoutError):
                raise ConnectTimeoutError(self, f"Connection to {self.host} timed out.") from error
            raise NewConnectionError(self, f"Failed to establish a new connection: {error}")

    class Connection(_Pinned, HTTPConnection):
        pass

    class SecureConnection(_Pinned, HTTPSConnection):
        pass

    class Pool(HTTPConnectionPool):
        ConnectionCls = Connection

    class SecurePool(HTTPSConnectionPool):
        ConnectionCls = SecureConnection

    class Adapter(HTTPAdapter):
        def init_poolmanager(self, *args, **kwargs):
            super().init_poolmanager(*args, **kwargs)
            self.poolmanager.pool_classes_by_scheme = {"http": Pool, "https": SecurePool}

    return Adapter()


def _get(session: requests.Session, url: str, *, timeout: float) -> requests.Response:
    """One validated, pinned GET; the body is streamed and nothing is redirected."""
    _check_time()
    addresses = check_public_url(url)
    adapter = _pinned_adapter(addresses)
    session.mount("http://", adapter)
    session.mount("https://", adapter)
    try:
        return session.get(
            url,
            headers=_HEADERS,
            timeout=min(timeout, max(MIN_READ_S, budget.remaining() - MODEL_RESERVE_S)),
            allow_redirects=False,
            stream=True,
        )
    except requests.RequestException as exc:
        raise fetch_failed("The site did not respond.") from exc


def _check_time() -> None:
    """A site that redirects forever or drips its page must not use up the whole request."""
    if budget.remaining() < MODEL_RESERVE_S:
        raise fetch_failed("The site is too slow.")


def fetch_html(url: str, *, timeout: float, max_bytes: int) -> str:
    """GET `url`, following redirects manually so each hop is validated."""
    return _fetch(
        url,
        timeout=timeout,
        max_bytes=max_bytes,
        kinds=("text/html", "application/xhtml+xml"),
        not_ok="The link is not a web page.",
    )


def fetch_json(url: str, *, timeout: float, max_bytes: int):
    """GET a JSON document (an oEmbed answer, say), with the same safety checks."""
    text = _fetch(
        url,
        timeout=timeout,
        max_bytes=max_bytes,
        kinds=("application/json", "text/json", "text/javascript"),
        not_ok="The answer is not JSON.",
    )
    try:
        return json.loads(text)
    except json.JSONDecodeError as exc:
        raise fetch_failed("The answer is not valid JSON.") from exc


def resolve_url(url: str, *, timeout: float) -> str:
    """Where a short link (vm.tiktok.com/...) finally lands, without reading any page."""
    current = url
    with requests.Session() as session:
        for _ in range(MAX_REDIRECTS + 1):
            # GET, not HEAD (some sites answer HEAD with 405); the body is never read.
            response = _get(session, current, timeout=timeout)
            with response:
                location = response.headers.get("Location") if response.is_redirect else None
            if not location:
                return current
            current = urljoin(current, location)
    raise fetch_failed("Too many redirects.")


def _fetch(url: str, *, timeout: float, max_bytes: int, kinds: tuple, not_ok: str) -> str:
    current = url
    with requests.Session() as session:
        for _ in range(MAX_REDIRECTS + 1):
            response = _get(session, current, timeout=timeout)
            with response:
                if response.is_redirect:
                    location = response.headers.get("Location")
                    if not location:
                        raise fetch_failed("Bad redirect.")
                    current = urljoin(current, location)
                    continue
                if response.status_code >= 400:
                    raise fetch_failed(f"The site answered with status {response.status_code}.")
                kind = response.headers.get("Content-Type", "").split(";")[0].strip().lower()
                if kind not in kinds:
                    raise bad_request(not_ok)
                return _read_capped(response, max_bytes)
    raise fetch_failed("Too many redirects.")


_META_CHARSET = re.compile(rb"""<meta[^>]{0,300}?charset\s*=\s*["']?\s*([A-Za-z0-9_.:-]+)""", re.I)
_HEADER_CHARSET = re.compile(r"""charset\s*=\s*["']?\s*([A-Za-z0-9_.:-]+)""", re.I)


def _read_capped(response: requests.Response, max_bytes: int) -> str:
    chunks, size = [], 0
    try:
        for chunk in response.iter_content(chunk_size=65536):
            size += len(chunk)
            if size > max_bytes:
                raise fetch_failed("The page is too large.")
            chunks.append(chunk)
            _check_time()
    except (requests.RequestException, OSError) as exc:  # reset, timeout, bad gzip, ...
        raise fetch_failed("The site stopped answering.") from exc
    return decode_body(b"".join(chunks), response.headers.get("Content-Type", ""))


# Character sets pages really use. Python also has codecs such as "hex" or "punycode",
# which a page must not pick.
_PAGE_CODEC = re.compile(r"(utf-(8|16|32)|iso8859|cp\d|koi8|mac|gb|big5|shift_jis|euc|ascii)")


def _known(name: str | None) -> str | None:
    """Python's name for a page's declared charset, or None if it is not one we decode."""
    if not name:
        return None
    try:
        codec = codecs.lookup(name.strip()).name
    except LookupError:
        return None
    return codec if _PAGE_CODEC.match(codec) else None


def decode_body(body: bytes, content_type: str = "") -> str:
    """Text of a page: byte-order mark, then the header's charset, then <meta>, then UTF-8.

    `requests` guesses ISO-8859-1 when the header names no charset, which turns
    Hebrew into mojibake, so its guess is not used. A page that declares nothing
    and is not valid UTF-8 is most likely an old Hebrew site: windows-1255.
    """
    if body.startswith(codecs.BOM_UTF8):
        return body[len(codecs.BOM_UTF8) :].decode("utf-8", errors="replace")
    if body.startswith((codecs.BOM_UTF16_LE, codecs.BOM_UTF16_BE)):
        return body.decode("utf-16", errors="replace")
    match = _HEADER_CHARSET.search(content_type)
    declared = _known(match.group(1) if match else None)
    if not declared:
        meta = _META_CHARSET.search(body[:MAX_META_BYTES])
        declared = _known(meta.group(1).decode("ascii") if meta else None)
    if declared:
        return body.decode(declared, errors="replace")
    try:
        return body.decode("utf-8")
    except UnicodeDecodeError:
        return body.decode("windows-1255", errors="replace")
