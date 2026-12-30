import Image from "next/image";
import Link from "next/link";
import type { PostSummary } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { cardPaddingClass, mediaCardLinkClass } from "@/lib/styles";

/** One news post on the listing page. `featured` (the newest): wide, with a larger title and its photo beside it. */
export function PostCard({ post, featured = false }: { post: PostSummary; featured?: boolean }) {
  return (
    <Link
      href={`/news/${post.slug}`}
      className={`${mediaCardLinkClass} flex h-full flex-col ${featured ? "lg:flex-row" : ""} ${featured && !post.cover_image_url ? "lg:max-w-3xl" : ""}`}
    >
      {post.cover_image_url && (
        <div className={`relative aspect-[16/9] bg-surface-muted ${featured ? "lg:w-7/12 lg:shrink-0" : ""}`}>
          <Image
            src={post.cover_image_url}
            alt={post.cover_image_alt}
            fill
            sizes={featured ? "(min-width: 1024px) 710px, calc(100vw - 2rem)" : "(min-width: 1024px) 384px, (min-width: 640px) calc(50vw - 2.5rem), calc(100vw - 2rem)"}
            className="object-cover"
          />
        </div>
      )}
      <div className={`${cardPaddingClass} flex flex-1 flex-col ${featured ? "lg:justify-center" : ""}`}>
        <p className="text-sm font-bold text-accent-700">
          {post.kind === "event" ? "Event" : "News"},{" "}
          <time dateTime={post.published_at}>{formatDate(post.published_at)}</time>
        </p>
        <h3 className={`mt-2 font-bold group-hover:underline ${featured ? "text-2xl lg:text-4xl" : "text-xl"}`}>{post.title}</h3>
        <p className={`mt-2 leading-relaxed text-ink-muted ${featured ? "max-w-2xl text-lg" : "flex-1"}`}>{post.summary}</p>
        <span className="mt-5 font-bold text-primary-700">
          Read more <span aria-hidden="true">→</span>
        </span>
      </div>
    </Link>
  );
}
