import type { ReactNode } from "react";
import type { Photo } from "@/content/photos";
import type { HeroVideo } from "@/lib/api";
import { containerClass, splitGridClass, splitMediaClass, splitTextClass } from "@/lib/styles";
import { HeaderMedia } from "./HeaderMedia";

type PageHeaderProps = {
  title: string;
  lead?: string;
  /** A fact about the page (levels and ages, "Event"), not decoration. */
  eyebrow?: string;
  /** Leads the page: right half on large screens, edge to edge above the title on phones. */
  photo?: Photo;
  /** A muted, looping clip over the photo (after page load; never for reduced motion or data saver). */
  video?: HeroVideo;
  children?: ReactNode;
};

/**
 * The top of every inner page: title and lead, beside a photo when the page has one. The photo keeps
 * its own 16:9 shape at every width, so nobody at the edge of a group is cut off.
 */
export function PageHeader({ title, lead, eyebrow, photo, video, children }: PageHeaderProps) {
  const text = (
    <>
      {eyebrow && <p className="mb-3 font-bold text-accent-700">{eyebrow}</p>}
      <h1 className="max-w-4xl text-4xl font-extrabold leading-[1.08] tracking-tight sm:text-5xl lg:text-6xl">{title}</h1>
      {lead && <p className="mt-5 max-w-2xl text-lg leading-relaxed text-ink-muted sm:text-xl sm:leading-relaxed">{lead}</p>}
      {children}
    </>
  );

  if (!photo) {
    return (
      <header data-page-header className="bg-surface-muted">
        <div className={`${containerClass} py-10 sm:py-16 lg:py-20`}>{text}</div>
      </header>
    );
  }
  return (
    <header data-page-header className={`${splitGridClass} bg-surface-muted`}>
      <div className={`${splitTextClass} order-2 flex flex-col items-start justify-center py-9 sm:py-14 lg:order-none lg:py-16`}>{text}</div>
      <HeaderMedia
        photo={photo}
        video={video}
        className={`${splitMediaClass} order-1 aspect-video lg:order-none lg:rounded-bl-[6rem]`}
      />
    </header>
  );
}
