import type { Photo } from "@/content/photos";
import type { HeroVideo } from "@/lib/api";
import { HeroBackgroundVideo } from "./HeroBackgroundVideo";
import { PagePhoto } from "./PagePhoto";

/**
 * The photo that leads a page: in the server HTML, so it is there at first paint, and full colour
 * (no text sits on it, so no tint). With `video`, the clip fades in over it, framed the same way, once the page has
 * loaded; reduced motion, data saver and blocked autoplay simply keep the photo.
 */
export function HeaderMedia({ photo, video, className = "" }: { photo: Photo; video?: HeroVideo; className?: string }) {
  return (
    <div className={`relative isolate overflow-hidden bg-primary-100 ${className}`}>
      <div className="absolute inset-0 -z-30">
        <PagePhoto photo={photo} eager sizes="(min-width: 1024px) 55vw, 100vw" />
      </div>
      {/* No poster: the photo underneath already is one, and a second copy would be downloaded. */}
      {video && <HeroBackgroundVideo videos={[{ ...video, poster_url: "" }]} className={photo.zoom} focus={photo.focus} />}
    </div>
  );
}
