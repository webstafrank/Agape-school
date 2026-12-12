import Image from "next/image";
import Link from "next/link";
import type { PostSummary } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { cardPaddingClass, eyebrowClass, mediaCardLinkClass } from "@/lib/styles";

/** Card for one news post or event on the listing page. */
export function PostCard({ post }: { post: PostSummary }) {
  return (
    <Link
      href={`/news/${post.slug}`}
      className={`${mediaCardLinkClass} flex h-full flex-col`}
    >
      {post.cover_image_url && (
        <div className="relative aspect-[16/9] bg-surface-muted">
          <Image
            src={post.cover_image_url}
            alt={post.cover_image_alt}
            fill
            sizes="(min-width: 1024px) 352px, (min-width: 640px) calc(50vw - 2.5rem), calc(100vw - 2rem)"
            className="object-cover"
          />
        </div>
      )}
      <div className={`${cardPaddingClass} flex flex-1 flex-col`}>
        <p className={`${eyebrowClass} text-accent-700`}>
          {post.kind === "event" ? "Event" : "News"} ·{" "}
          <time dateTime={post.published_at}>{formatDate(post.published_at)}</time>
        </p>
        <h3 className="mt-2 text-xl font-bold group-hover:underline">{post.title}</h3>
        <p className="mt-2 flex-1 leading-relaxed text-ink-muted">{post.summary}</p>
        <span className="mt-5 font-bold text-primary-700">
          Read more <span aria-hidden="true">→</span>
        </span>
      </div>
    </Link>
  );
}
