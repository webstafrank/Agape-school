/** Home page copy. Edit here, not in components. */

export const homeHero = {
  eyebrow: "Welcome to Agape Education Center",
  // The motto itself comes from `site.motto`.
  lead: "A caring, faith-filled community where every child is known, nurtured, and inspired to grow — from their first day of Kindergarten through Junior Secondary.",
  primaryCta: { label: "Apply for admission", href: "/admissions" },
  secondaryCta: { label: "Explore academics", href: "/academics" },
  // The "scroll down" cue at the foot of the full-screen hero; it jumps to the first section.
  scrollCue: { label: "Discover more", target: "life-at-agape" },
  // Background video toggle (WCAG 2.2.2: moving content can be paused).
  video: { pause: "Pause video", play: "Play video" },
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
