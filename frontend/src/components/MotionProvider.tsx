"use client";

import { LazyMotion } from "framer-motion";
import type { ReactNode } from "react";

const loadFeatures = () => import("@/lib/motionFeatures").then((mod) => mod.default);

/**
 * Lets `m.*` components animate without shipping framer-motion's animation
 * engine in the page's first JavaScript: the features load asynchronously after
 * hydration. Until they arrive, `m` elements render their server markup as-is,
 * which is why initial states must never hide content (see Hero).
 *
 * `strict` makes a stray `motion.*` component throw in development, so the full
 * bundle can't sneak back in.
 */
export function MotionProvider({ children }: { children: ReactNode }) {
  return (
    <LazyMotion features={loadFeatures} strict>
      {children}
    </LazyMotion>
  );
}
