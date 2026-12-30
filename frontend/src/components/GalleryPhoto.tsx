import Image from "next/image";
import type { GalleryItem } from "@/lib/api";

/** Photos aim for this height (rem) on tablets and on desktops; a row then grows to fill the width. */
const ROW_REM = { sm: 10, lg: 17 };
/** A photo alone on the last row stops growing at this height instead of filling the page. */
const MAX_REM = 28;

/**
 * One photo in the gallery, at its own shape (4:3 if the admin didn't record its size). A list item
 * for a wrapping flex row: its share of the row follows its width-to-height ratio, so the photos in
 * a row come out the same height. Edge to edge on phones, like a photo feed.
 */
export function GalleryPhoto({ photo }: { photo: GalleryItem }) {
  const ratio = photo.width && photo.height ? photo.width / photo.height : 4 / 3;
  return (
    <li
      className="sm:max-w-(--most) sm:grow-(--ratio) sm:basis-(--basis) lg:basis-(--basis-lg)"
      style={
        { "--ratio": ratio.toFixed(3), "--basis": `${(ratio * ROW_REM.sm).toFixed(2)}rem`,
          "--basis-lg": `${(ratio * ROW_REM.lg).toFixed(2)}rem`, "--most": `${(ratio * MAX_REM).toFixed(2)}rem` } as React.CSSProperties
      }
    >
      <figure>
        <div className="relative -mx-4 overflow-hidden bg-primary-100 sm:mx-0 sm:rounded-2xl" style={{ aspectRatio: ratio.toFixed(3) }}>
          <Image
            src={photo.url}
            alt={photo.alt_text}
            fill
            sizes="(min-width: 1024px) 45vw, (min-width: 640px) 60vw, 100vw"
            className="object-cover"
          />
        </div>
        <figcaption className="mt-3">
          <span className="block font-bold text-primary-900">{photo.title}</span>
          {photo.caption && <span className="block text-ink-muted">{photo.caption}</span>}
        </figcaption>
      </figure>
    </li>
  );
}
