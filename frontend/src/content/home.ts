/** Home page copy. Edit here, not in components. */

import { heroMedia } from "./photos";
import type { HeroVideo } from "@/lib/api";

export const homeHero = {
  // The heading is the school name with the motto as its large line; both come from `site`.
  lead: "A caring, faith-filled community where every child is known, nurtured, and inspired to grow — from their first day of Kindergarten through Junior Secondary.",
  primaryCta: { label: "Apply for admission", href: "/admissions" },
  secondaryCta: { label: "Explore academics", href: "/academics" },
  // Background video toggle (WCAG 2.2.2: moving content can be paused).
  videoToggle: { pause: "Pause video", play: "Play video" },
  /**
   * The home clip, always (owner decision, 2026-12-16): the school's own footage. Clips an admin marks
   * for the hero in the portal are not shown on the home page. Muted, looped, after the page has loaded.
   *
   * How it is cut, and why, is in `photos.ts` (heroMedia). id 0 never clashes with a database id
   * (they start at 1).
   */
  video: {
    id: 0,
    url: heroMedia.clipUrl,
    poster_url: heroMedia.photo.src,
    alt_text: heroMedia.photo.alt,
  } satisfies HeroVideo,
};

/** The home page's large statement. The wording is the About story's own explanation of the name. */
export const meaning = {
  before: "“Agape” means",
  word: "selfless love",
  after: ", the kind of love we aim to show every learner who walks through our gates.",
  link: { label: "Read our story", href: "/about#story" },
};

export const sectionsIntro = {
  heading: "Three sections, one journey",
  lead: "Each stage builds on the last, so children move forward with confidence.",
  // Section cards come from `academicSections` in ./academics.ts.
};

export const admissionsCta = {
  heading: "Admissions are open",
  body: "Visit us, meet our teachers, and see where your child's future begins.",
  cta: { label: "Start your application", href: "/admissions" },
};
