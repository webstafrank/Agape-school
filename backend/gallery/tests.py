import pytest
from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.core.management import call_command
from django.urls import reverse
from rest_framework.test import APIClient

from .management.commands.seed_gallery_photos import PHOTOS
from .models import MediaItem, youtube_id

User = get_user_model()
URL = "/api/gallery/"
PHOTO_URL = "https://res.cloudinary.com/njy6wgkg/image/upload/sample.jpg"


@pytest.fixture
def api():
    return APIClient()


def make_item(**kwargs):
    defaults = {"kind": MediaItem.Kind.PHOTO, "title": "Item", "alt_text": "Alt", "url": PHOTO_URL}
    defaults.update(kwargs)
    return MediaItem.objects.create(**defaults)


def test_url_is_routed():
    assert reverse("gallery-list") == URL


def test_new_items_are_unapproved_by_default(db):
    assert make_item().is_approved is False


def test_unapproved_media_never_appears_publicly(api, db):
    make_item(title="Approved photo", is_approved=True)
    make_item(title="Pending photo")
    make_item(title="Pending video", kind=MediaItem.Kind.VIDEO, url="https://youtu.be/dQw4w9WgXcQ")
    for params in ({}, {"kind": "photo"}, {"kind": "video"}):
        res = api.get(URL, params)
        assert res.status_code == 200
        assert "Pending" not in res.content.decode()
    assert [i["title"] for i in api.get(URL).json()] == ["Approved photo"]


def test_unapproving_hides_an_item_again(api, db):
    admin = User.objects.create_user("admin1", password="x", role="admin")
    item = make_item(title="Was public")
    item.approve(admin)
    item.save()
    assert len(api.get(URL).json()) == 1
    item.unapprove()
    item.save()
    assert api.get(URL).json() == []


def test_staff_or_admin_tokens_do_not_reveal_pending_media(api, db):
    # The public endpoint ignores credentials entirely.
    admin = User.objects.create_user("admin2", password="x", role="admin", is_staff=True, is_superuser=True)
    api.force_authenticate(admin)
    make_item(title="Pending")
    assert api.get(URL).json() == []


def test_public_payload_hides_approval_metadata(api, db):
    make_item(is_approved=True)
    item = api.get(URL).json()[0]
    assert set(item) == {"id", "kind", "title", "caption", "alt_text", "url", "poster_url", "width", "height", "youtube_id"}


def test_filter_by_kind_and_youtube_id(api, db):
    make_item(title="P", is_approved=True)
    make_item(title="V", kind=MediaItem.Kind.VIDEO, url="https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=5", is_approved=True)
    videos = api.get(URL, {"kind": "video"}).json()
    assert [v["title"] for v in videos] == ["V"]
    assert videos[0]["youtube_id"] == "dQw4w9WgXcQ"
    assert api.get(URL, {"kind": "photo"}).json()[0]["youtube_id"] is None


def test_read_only(api, db):
    assert api.post(URL, {"title": "x"}, format="json").status_code == 405


@pytest.mark.parametrize(
    "url,expected",
    [
        ("https://youtu.be/dQw4w9WgXcQ", "dQw4w9WgXcQ"),
        ("https://www.youtube.com/embed/dQw4w9WgXcQ", "dQw4w9WgXcQ"),
        ("https://youtube.com/shorts/dQw4w9WgXcQ?si=abc", "dQw4w9WgXcQ"),
        ("https://res.cloudinary.com/njy6wgkg/video/upload/clip.mp4", None),
        ("https://evil.example/?u=https://youtu.be/dQw4w9WgXcQ", None),
    ],
)
def test_youtube_id(url, expected):
    assert youtube_id(url) == expected


@pytest.mark.parametrize("url", ["http://res.cloudinary.com/a.jpg", "https://random-host.example/a.jpg",
                                 # A browser opens evil.example for both (backslash / userinfo tricks).
                                 "https://evil.example\\@res.cloudinary.com/a.jpg",
                                 "https://user:pw@res.cloudinary.com/a.jpg"])
def test_photo_must_come_from_allowed_https_host(db, url):
    with pytest.raises(ValidationError) as exc:
        MediaItem(kind=MediaItem.Kind.PHOTO, title="t", alt_text="a", url=url).full_clean()
    assert "url" in exc.value.message_dict


def test_video_must_be_https(db):
    with pytest.raises(ValidationError):
        MediaItem(kind=MediaItem.Kind.VIDEO, title="t", alt_text="a", url="http://example.com/v.mp4").full_clean()
    MediaItem(kind=MediaItem.Kind.VIDEO, title="t", alt_text="a", url="https://youtu.be/dQw4w9WgXcQ").full_clean()


def test_admin_approve_action_records_who_approved(client, db):
    admin = User.objects.create_superuser("boss", "boss@example.com", "pw", role="admin")
    client.force_login(admin)
    item = make_item()
    res = client.post(
        "/admin/gallery/mediaitem/",
        {"action": "approve_selected", "_selected_action": [item.pk]},
    )
    assert res.status_code == 302
    item.refresh_from_db()
    assert item.is_approved and item.approved_by == admin and item.approved_at is not None


def test_google_photos_direct_image_links_are_allowed(db):
    MediaItem(
        kind=MediaItem.Kind.PHOTO, title="t", alt_text="a",
        url="https://lh3.googleusercontent.com/pw/AP1GczExample=w2400",
    ).full_clean()


@pytest.mark.parametrize(
    "url", ["https://photos.app.goo.gl/UcTH5yedDRE9vWQy9", "https://photos.google.com/share/AF1QipExample"]
)
def test_google_photos_share_page_links_are_rejected(db, url):
    # A share link is an HTML page, not an image; next/image can't render it.
    with pytest.raises(ValidationError) as exc:
        MediaItem(kind=MediaItem.Kind.PHOTO, title="t", alt_text="a", url=url).full_clean()
    assert "url" in exc.value.message_dict


def test_seed_gallery_photos_adds_five_approved_photos_once(api, db):
    call_command("seed_gallery_photos")
    call_command("seed_gallery_photos")
    assert MediaItem.objects.count() == len(PHOTOS) == 5

    public = api.get(URL).json()
    assert [p["title"] for p in public] == [p["title"] for p in PHOTOS]  # sort order kept
    assert all(p["kind"] == "photo" and p["url"].startswith("https://lh3.googleusercontent.com/pw/") for p in public)
    assert all(p["alt_text"] and p["width"] and p["height"] for p in public)
    assert MediaItem.objects.filter(is_approved=True, approved_at__isnull=False).count() == 5


def test_seed_gallery_photos_never_overwrites_admin_edits(db):
    call_command("seed_gallery_photos")
    first = MediaItem.objects.order_by("sort_order").first()
    first.title = "Edited by admin"
    first.unapprove()
    first.save()
    call_command("seed_gallery_photos")
    first.refresh_from_db()
    assert first.title == "Edited by admin" and first.is_approved is False
    assert MediaItem.objects.count() == 5


def test_seed_gallery_photos_never_resurrects_a_deleted_photo(api, db):
    # e.g. a parent withdrew consent and the admin deleted the photo.
    call_command("seed_gallery_photos")
    removed = MediaItem.objects.get(title="Kindergarten friends")
    removed_url = removed.url
    removed.delete()
    call_command("seed_gallery_photos")
    assert not MediaItem.objects.filter(url=removed_url).exists()
    assert "Kindergarten friends" not in api.get(URL).content.decode()


def test_seed_gallery_photos_does_not_duplicate_a_photo_whose_link_was_replaced(db):
    call_command("seed_gallery_photos")
    item = MediaItem.objects.order_by("sort_order").first()
    item.url = item.url.replace("=w2400", "=w1600")
    item.save()
    call_command("seed_gallery_photos")
    assert MediaItem.objects.count() == 5


def test_seed_gallery_photos_does_nothing_when_gallery_already_has_media(db):
    make_item(title="Admin's own photo")
    call_command("seed_gallery_photos")
    assert list(MediaItem.objects.values_list("title", flat=True)) == ["Admin's own photo"]


def test_google_photos_links_outside_shared_albums_are_rejected(db):
    # lh3 also serves profile pictures, Blogger, Drive...; only /pw/ (shared albums) is allowed.
    with pytest.raises(ValidationError) as exc:
        MediaItem(
            kind=MediaItem.Kind.PHOTO, title="t", alt_text="a",
            url="https://lh3.googleusercontent.com/a/ACg8ocProfilePic=s96-c",
        ).full_clean()
    assert "url" in exc.value.message_dict


# ---------------------------------------------------------------- home hero videos

HERO = "/api/gallery/hero/"
CLIP = "https://media.example.invalid/clips/assembly.mp4"


def hero_video(**kwargs):
    return make_item(kind=MediaItem.Kind.VIDEO, url=kwargs.pop("url", CLIP), show_in_hero=True, **kwargs)


def test_hero_url_is_routed():
    assert reverse("gallery-hero") == HERO


def test_hero_lists_only_approved_videos_chosen_for_the_hero(api, db):
    hero_video(title="Assembly", is_approved=True, sort_order=2, poster_url=PHOTO_URL)
    hero_video(title="Sports day", is_approved=True, sort_order=1, url="https://media.example.invalid/sports.webm")
    hero_video(title="Pending clip")  # chosen for the hero but NOT approved
    make_item(title="Approved, not chosen", kind=MediaItem.Kind.VIDEO, url=CLIP, is_approved=True)
    make_item(title="Approved photo", is_approved=True)
    res = api.get(HERO)
    assert res.status_code == 200
    body = res.json()
    assert [v["url"] for v in body] == ["https://media.example.invalid/sports.webm", CLIP]  # sort order
    assert set(body[0]) == {"id", "url", "poster_url", "alt_text"}  # no approval metadata, no titles
    assert body[1]["poster_url"] == PHOTO_URL
    assert "Pending" not in res.content.decode()


def test_unapproving_removes_a_video_from_the_hero(api, db):
    item = hero_video(is_approved=True)
    assert len(api.get(HERO).json()) == 1
    item.unapprove()
    item.save()
    assert api.get(HERO).json() == []


def test_hero_never_serves_youtube_even_if_saved_without_validation(api, db):
    # objects.create() skips clean(), as a bulk update or shell edit would.
    hero_video(is_approved=True, url="https://youtu.be/dQw4w9WgXcQ")
    assert api.get(HERO).json() == []


def test_hero_is_capped_and_public_read_only(api, db):
    for i in range(8):
        hero_video(is_approved=True, sort_order=i)
    assert len(api.get(HERO).json()) == 6
    assert api.post(HERO, {}).status_code == 405


@pytest.mark.parametrize("kwargs,message", [
    ({"kind": MediaItem.Kind.PHOTO, "url": PHOTO_URL}, "Only videos"),
    ({"kind": MediaItem.Kind.VIDEO, "url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ"}, "YouTube"),
])
def test_only_direct_video_files_can_be_chosen_for_the_hero(db, kwargs, message):
    item = MediaItem(title="X", alt_text="Alt", show_in_hero=True, **kwargs)
    with pytest.raises(ValidationError) as err:
        item.full_clean()
    assert message in " ".join(err.value.message_dict["show_in_hero"])


def test_a_direct_video_file_can_be_chosen_for_the_hero(db):
    MediaItem(title="X", alt_text="Alt", kind=MediaItem.Kind.VIDEO, url=CLIP, show_in_hero=True).full_clean()


def test_new_videos_are_not_in_the_hero_by_default(db):
    assert make_item(kind=MediaItem.Kind.VIDEO, url=CLIP).show_in_hero is False


def test_admin_has_no_show_in_hero_setting(client, db):
    """The home hero always plays the school's own clip, so the portal offers no hero choice."""
    admin = User.objects.create_superuser("heroless", "heroless@example.com", "pw", role="admin")
    client.force_login(admin)
    item = make_item(kind=MediaItem.Kind.VIDEO, url=CLIP)
    for page in ("/admin/gallery/mediaitem/", f"/admin/gallery/mediaitem/{item.pk}/change/"):
        res = client.get(page)
        assert res.status_code == 200
        body = res.content.decode()
        assert "show_in_hero" not in body
        assert "show in home hero" not in body.lower()
