import type { Metadata } from "next";
import { EmptyState } from "@/components/EmptyState";
import { GalleryPhoto } from "@/components/GalleryPhoto";
import { GalleryVideo } from "@/components/GalleryVideo";
import { PageHeader } from "@/components/PageHeader";
import { Reveal } from "@/components/Reveal";
import { AdmissionsCta } from "@/components/AdmissionsCta";
import { Section } from "@/components/Section";
import { SectionHeading } from "@/components/SectionHeading";
import { gallery } from "@/content/gallery";
import { getGallery, type GalleryItem } from "@/lib/api";
import { pageMetadata } from "@/lib/metadata";
import { gridGapClass, headingGapClass } from "@/lib/styles";

export const metadata: Metadata = pageMetadata({ title: gallery.title, description: gallery.lead, path: "/gallery" });

// Newly approved media appears within a minute, without a redeploy.
export const revalidate = 60;

async function loadGallery(): Promise<GalleryItem[] | null> {
  try {
    return await getGallery();
  } catch {
    return null;
  }
}

export default async function GalleryPage() {
  const items = await loadGallery();

  return (
    <>
      <PageHeader title={gallery.title} lead={gallery.lead} eyebrow="Life at Agape" />
      {items === null ? (
        <Section label={gallery.title}>
          <EmptyState role="alert">{gallery.unavailable}</EmptyState>
        </Section>
      ) : (
        <GallerySections items={items} />
      )}
    </>
  );
}

function GallerySections({ items }: { items: GalleryItem[] }) {
  const photos = items.filter((i) => i.kind === "photo");
  const videos = items.filter((i) => i.kind === "video");

  return (
    <>
      <Section labelledBy={gallery.photos.id}>
        <SectionHeading id={gallery.photos.id} title={gallery.photos.heading} />
        <div className={headingGapClass}>
          {photos.length === 0 ? (
            <EmptyState>{gallery.photos.empty}</EmptyState>
          ) : (
            <ul className={`grid ${gridGapClass} sm:grid-cols-2 lg:grid-cols-3`}>
              {photos.map((photo, i) => (
                <li key={photo.id}>
                  <Reveal delay={(i % 3) * 0.08} className="h-full">
                    <GalleryPhoto photo={photo} />
                  </Reveal>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Section>

      <Section labelledBy={gallery.videos.id} tone="muted">
        <SectionHeading id={gallery.videos.id} title={gallery.videos.heading} />
        <div className={headingGapClass}>
          {videos.length === 0 ? (
            <EmptyState>{gallery.videos.empty}</EmptyState>
          ) : (
            <ul className={`grid ${gridGapClass} md:grid-cols-2`}>
              {videos.map((video, i) => (
                <li key={video.id}>
                  <Reveal delay={(i % 2) * 0.08} className="h-full">
                    <GalleryVideo video={video} />
                  </Reveal>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Section>

      <AdmissionsCta />
    </>
  );
}
