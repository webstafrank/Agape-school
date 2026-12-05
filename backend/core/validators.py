"""Validators for hosted media URLs.

Media binaries never live in this repo or on this server: admins paste the
URL of a file hosted in cloud storage (e.g. Cloudinary). Images are rendered
with next/image, which only loads from allow-listed hosts, so image URLs must
come from a host in settings.MEDIA_IMAGE_HOSTS (keep it in sync with
IMAGE_REMOTE_HOSTS on the frontend).
"""
import unicodedata
from urllib.parse import urlparse

from django.conf import settings
from django.core.exceptions import ValidationError


def validate_https_url(value: str) -> None:
    if urlparse(value).scheme != "https":
        raise ValidationError("Use a secure link that starts with https://.")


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
    parsed = urlparse(value)
    # Any userinfo ("user:pw@host", "evil.com%5C@host", a stray "@") is refused: it can carry
    # credentials, and it is the usual way to make one host look like another. The host is then
    # the same for urlparse and for a browser.
    if "@" in parsed.netloc or parsed.username is not None or parsed.password is not None:
        raise ValidationError('Paste the plain image link, with no user name, password or "@" before the host.')
    host = (parsed.hostname or "").lower()
    allowed = settings.MEDIA_IMAGE_HOSTS
    if host not in allowed:
        raise ValidationError(
            f"Images must be hosted on one of: {', '.join(allowed)}. "
            "Upload the image there first, then paste its link."
        )
    # Some hosts serve everyone's images; only accept the path we actually use
    # (e.g. Google Photos shared albums live under lh3.googleusercontent.com/pw/).
    prefix = settings.MEDIA_IMAGE_PATH_PREFIXES.get(host)
    if prefix and not parsed.path.startswith(prefix):
        raise ValidationError(
            f"Links from {host} must start with https://{host}{prefix} "
            "(open the shared photo, right-click it, and copy the image address)."
        )
