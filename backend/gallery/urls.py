from django.urls import path

from .views import HeroVideosView, PublicGalleryView

urlpatterns = [
    path("", PublicGalleryView.as_view(), name="gallery-list"),
    path("hero/", HeroVideosView.as_view(), name="gallery-hero"),
]
