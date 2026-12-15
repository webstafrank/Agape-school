/** Home page copy. Edit here, not in components. */

import type { HeroVideo } from "@/lib/api";

export const homeHero = {
  // The yellow line above the headline. The motto text comes from `site.motto` (without its full stop);
  // the headline is the school name, `site.name`.
  eyebrowLabel: "Motto",
  lead: "A caring, faith-filled community where every child is known, nurtured, and inspired to grow — from their first day of Kindergarten through Junior Secondary.",
  primaryCta: { label: "Apply for admission", href: "/admissions" },
  secondaryCta: { label: "Explore academics", href: "/academics" },
  // The "scroll down" cue at the foot of the full-screen hero; it jumps to the first section.
  scrollCue: { label: "Discover more", target: "life-at-agape" },
  // Background video toggle (WCAG 2.2.2: moving content can be paused).
  video: { pause: "Pause video", play: "Play video" },
  /**
   * The clip behind the hero when an admin has chosen no hero clips (or the API is down). Once an
   * admin picks clips in the portal, those play instead (owner decision). It is the school's own
   * footage, supplied by the school. id 0 never clashes with a database id (they start at 1). The
   * poster is frame 1s (frame 0 is black), scaled by Cloudinary to 1280px wide.
   */
  defaultVideo: {
    id: 0,
    url: "https://res.cloudinary.com/njy6wgkg/video/upload/v1797368358/herovid.mp4",
    poster_url: "https://res.cloudinary.com/njy6wgkg/video/upload/so_1,q_auto,w_1280/v1797368358/herovid.jpg",
    alt_text: "Pupils of Agape Education Center gathered outside for assembly",
  } satisfies HeroVideo,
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
