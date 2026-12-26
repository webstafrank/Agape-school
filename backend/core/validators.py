"""Validators for hosted media URLs.

Media binaries never live in this repo or on this server: admins paste the
URL of a file hosted in cloud storage (e.g. Cloudinary). Images are rendered
with next/image, which only loads from allow-listed hosts, so image URLs must
come from a host in settings.MEDIA_IMAGE_HOSTS (keep it in sync with
IMAGE_REMOTE_HOSTS on the frontend).
"""
import unicodedata
from urllib.parse import unquote, urlparse

from django.conf import settings
from django.core.exceptions import ValidationError


def _parse(value: str):
    try:
        return urlparse(value)
    except ValueError:  # e.g. "https://[res.cloudinary.com/x": it was an unhandled error (HTTP 500)
        raise ValidationError("That is not a valid link. Copy it again from the website.")


def validate_https_url(value: str) -> None:
    if _parse(value).scheme != "https":
        raise ValidationError("Use a secure link that starts with https://.")


def _fully_decoded(path: str) -> str:
    """Undo %-encoding, however many times it was applied ("%252e" is "%2e" is ".")."""
    while (decoded := unquote(path)) != path:
        path = decoded
    return path


def _is_unsafe_char(ch: str) -> bool:
    # Backslash: browsers (WHATWG URL) read it as "/" in https URLs, Python does not, so
    # "https://evil.com\@res.cloudinary.com/" is res.cloudinary.com to urlparse and evil.com to
    # the browser. Whitespace and control/format characters: browsers strip tabs and newlines
    # before parsing, and invisible characters hide what the link really is.
    return ch == "\\" or ch.isspace() or unicodedata.category(ch) in ("Cc", "Cf")


def validate_image_host(value: str) -> None:
    validate_https_url(value)
    if any(_is_unsafe_char(ch) for ch in value):
        raise ValidationError("Paste the plain image link: no spaces, backslashes or hidden characters.")
    parsed = _parse(value)
    # Any userinfo ("user:pw@host", "evil.com%5C@host", a stray "@") is refused: it can carry
    # credentials, and it is the usual way to make one host look like another. The host is then
    # the same for urlparse and for a browser.
    if "@" in parsed.netloc or parsed.username is not None or parsed.password is not None:
        raise ValidationError('Paste the plain image link, with no user name, password or "@" before the host.')
    try:
        port = parsed.port
    except ValueError:
        port = -1  # not a number
    if port not in (None, 443):
        raise ValidationError("Paste the plain image link, with no port number after the host.")
    host = (parsed.hostname or "").lower()
    allowed = settings.MEDIA_IMAGE_HOSTS
    if host not in allowed:
        raise ValidationError(
            f"Images must be hosted on one of: {', '.join(allowed)}. "
            "Upload the image there first, then paste its link."
        )
    # Browsers resolve "." and ".." steps (also written %2e) before asking for the file, so
    # "/ours/image/upload/../../../theirs/x.jpg" would pass the check below and load theirs.
    decoded = _fully_decoded(parsed.path)
    if any(step in (".", "..") for step in decoded.split("/")):
        raise ValidationError('Paste the plain image link, with no "." or ".." steps in it.')
    # Cloudinary's l_fetch / u_fetch layers paste a picture from ANY website onto one of ours.
    if host == "res.cloudinary.com" and "_fetch:" in decoded.lower():
        raise ValidationError("Paste the link of a picture uploaded to the school's Cloudinary account, "
                              "with no picture from another website added to it.")
    # Some hosts serve everyone's images; only accept the paths we actually use.
    prefixes = settings.MEDIA_IMAGE_PATH_PREFIXES.get(host)
    if prefixes and not parsed.path.startswith(prefixes):
        raise ValidationError(
            f"Links from {host} must start with https://{host}{prefixes[0]}. "
            + ("Upload the image to the school's own Cloudinary account, then copy its link."
               if host == "res.cloudinary.com"
               else "Open the shared photo, right-click it, and copy the image address.")
        )
