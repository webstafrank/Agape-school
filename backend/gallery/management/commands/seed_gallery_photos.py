"""Load the school's first gallery photos (approved, so they show publicly).

Run once per environment:  python manage.py seed_gallery_photos

Safe to re-run: it does nothing at all once the gallery has any items. That
matters for child safety: a photo an admin deleted (e.g. a parent withdrew
consent) or replaced must never come back because someone re-ran this. After
the first run, manage photos in Django admin (Gallery), not here.

The photos are hosted in a Google Photos shared album. `url` is the direct
image link (lh3.googleusercontent.com) taken from each album's share page,
with `=w2400` asking Google for a 2400px-wide version (smaller originals are
served at their own size). Width/height are those served sizes.

Parental consent for the children shown was confirmed by the school admin
before these were marked approved (2026-11-28).
"""
from django.core.management.base import BaseCommand
from django.utils import timezone

from gallery.models import MediaItem

LH3 = "https://lh3.googleusercontent.com/pw/"

PHOTOS = [
    {
        "title": "Welcome to Agape",
        "caption": "Our front gate, open to every learner.",
        "alt_text": "The black metal front gate of Sindo Agape Education Centre, with classrooms and the school grounds behind it.",
        "url": LH3 + "AP1GczPybMUbFW28IqjGItnaxfAzK1zfTEkISNWDSRVYxbXORHJ2yQdFgMDL1Vgh-16IsxCXbHYDBNWxxq7hefE8ybOSUrdQf9NkeBXMKCbWJ5icf4BOl4oQ=w2400",
        "width": 960,
        "height": 801,
    },
    {
        "title": "Maths in the Primary section",
        "caption": "Smiles all round in a maths lesson.",
        "alt_text": "A group of smiling Primary pupils in red sweaters and white shirts in front of a chalkboard of maths problems.",
        "url": LH3 + "AP1GczOA6_06SRjeCu6t3JC8YHQc4bnh3-5gsAdcTmeVta9D4MCaZKnLuMuA4SI_EVQ_fVk8WA26Kq5WhbtIWshfmjoTGXYkZniKndc3tJPbNwW3B0u-jqjL=w2400",
        "width": 2400,
        "height": 1800,
    },
    {
        "title": "Kindergarten friends",
        "caption": "Ready for a new day in Kindergarten.",
        "alt_text": "Three Kindergarten girls in school uniform standing side by side in the playground.",
        "url": LH3 + "AP1GczPosLM2ew9UxeEsJBBVtN3U_oGzGGMVDIZgfDF7nBoLKXhjr33VXt63d3EQFjGxG_zm75JmqjXRGPdpja9mez6ogfZNy2HfVCwXmY45LdkywUe9bC_n=w2400",
        "width": 960,
        "height": 739,
    },
    {
        "title": "Kindergarten class time",
        "caption": "Learning together in a Kindergarten classroom.",
        "alt_text": "Kindergarten pupils in red uniforms sitting together on the classroom floor, facing the front.",
        "url": LH3 + "AP1GczMlWQe-3tWjEOBP_TyTAig8OvvkVfcbhI116FSN9JpSX-pOk6Re-Oj4rtr9MB8-inh7y4O5b0EDIVXRS9QjpMg-hguWbcB2LXN2euI4dCRRQeDIczDf=w2400",
        "width": 2400,
        "height": 1105,
    },
    {
        "title": "Junior Secondary learners",
        "caption": "Junior Secondary learners with their teacher.",
        "alt_text": "Junior Secondary learners in red sweaters standing outdoors with their teacher, holding books and water bottles.",
        "url": LH3 + "AP1GczNQqIrktftJcdUmTXW15SRusWpMEDX9egZJ6h12HHQVzsX8eahkEonxWV0kfSkzEBsSxI6YH1F5pQEIpMkuoJ5GAT0MXyHipZu2-eFGzHjY_KWf-s6h=w2400",
        "width": 960,
        "height": 630,
    },
]


class Command(BaseCommand):
    help = "Add the school's first approved gallery photos (safe to run repeatedly)."

    def handle(self, *args, **options):
        if MediaItem.objects.exists():
            self.stdout.write("Gallery already has items; nothing added. Manage photos in Django admin.")
            return

        now = timezone.now()
        items = []
        for order, photo in enumerate(PHOTOS, start=1):
            item = MediaItem(
                kind=MediaItem.Kind.PHOTO, sort_order=order * 10, is_approved=True, approved_at=now, **photo
            )
            # Same host/path/https rules an admin's pasted link goes through.
            item.full_clean()
            items.append(item)
        # All or nothing: validate every photo before saving any.
        MediaItem.objects.bulk_create(items)
        self.stdout.write(self.style.SUCCESS(f"Gallery photos: {len(items)} added."))
