from rest_framework.generics import ListAPIView
from rest_framework.permissions import AllowAny

from .models import MediaItem, youtube_id
from .serializers import HeroVideoSerializer, PublicMediaItemSerializer

LIST_LIMIT = 200
HERO_LIMIT = 6  # a handful of short clips; each one is a separate download


class PublicGalleryView(ListAPIView):
    """Approved gallery media only. Filter with ?kind=photo|video."""

    permission_classes = (AllowAny,)
    authentication_classes = ()
    serializer_class = PublicMediaItemSerializer

    def get_queryset(self):
        qs = MediaItem.objects.approved()
        kind = self.request.query_params.get("kind")
        if kind in MediaItem.Kind.values:
            qs = qs.filter(kind=kind)
        return qs[:LIST_LIMIT]


class HeroVideosView(ListAPIView):
    """GET /api/gallery/hero/ — approved videos chosen for the home hero, in sort order.

    Approval is still required (hero_videos() builds on approved()). YouTube links are
    dropped even if one slipped past model validation (e.g. a bulk update), since
    they cannot play as a muted background <video>.
    """

    permission_classes = (AllowAny,)
    authentication_classes = ()
    serializer_class = HeroVideoSerializer
    pagination_class = None

    def get_queryset(self):
        items = MediaItem.objects.hero_videos()
        return [v for v in items[:50] if not youtube_id(v.url)][:HERO_LIMIT]
