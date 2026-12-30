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
      <PageHeader title={gallery.title} lead={gallery.lead} />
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
            // Rows that fill the width with every photo at its own shape: nobody is cropped out, and
            // no column is left short when there are only a few photos.
            <ul className="flex flex-col gap-8 sm:flex-row sm:flex-wrap sm:gap-x-6 lg:gap-x-8 lg:gap-y-10">
              {photos.map((photo) => (
                <GalleryPhoto key={photo.id} photo={photo} />
              ))}
            </ul>
          )}
        </div>
        {/* One line, not an empty section; it keeps the id the "Videos" menu link points at. */}
        {videos.length === 0 && (
          <p id={gallery.videos.id} className="mt-14 border-t border-surface-border pt-6 text-lg text-ink-muted">
            {gallery.videos.empty}
          </p>
        )}
      </Section>

      {videos.length > 0 && (
        <Section labelledBy={gallery.videos.id} tone="muted">
          <SectionHeading id={gallery.videos.id} title={gallery.videos.heading} />
          <ul className={`${headingGapClass} grid ${gridGapClass} md:grid-cols-2`}>
            {videos.map((video, i) => (
              <li key={video.id}>
                <Reveal delay={(i % 2) * 0.08} className="h-full">
                  <GalleryVideo video={video} />
                </Reveal>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <AdmissionsCta />
    </>
  );
}
