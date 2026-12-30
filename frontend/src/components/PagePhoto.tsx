import Image from "next/image";
import type { Photo } from "@/content/photos";

/** A photo that fills its parent (which must be `relative` with a set height or aspect ratio). */
export function PagePhoto({ photo, sizes, eager = false, className = "" }: { photo: Photo; sizes: string; eager?: boolean; className?: string }) {
  return (
    <Image
      src={photo.src}
      alt={photo.alt}
      fill
      sizes={sizes}
      // Above the fold it is the page's Largest Contentful Paint: load it at once, first in line.
      {...(eager ? { loading: "eager" as const, fetchPriority: "high" as const } : {})}
      className={`object-cover ${photo.focus ?? "object-center"} ${photo.zoom ?? ""} ${className}`}
    />
  );
}
