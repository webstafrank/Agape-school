"use client";

import type { FocusEvent, ReactNode } from "react";
import { railClass } from "@/lib/styles";

/** Tabbing to a card brings it fully into the rail. Scroll snapping otherwise leaves it mostly off screen. */
function showFocusedItem(e: FocusEvent<HTMLUListElement>) {
  if (e.target.matches(":focus-visible")) e.target.closest("li")?.scrollIntoView({ inline: "start", block: "nearest" });
}

/** A list that swipes sideways on phones and is a three-column grid from md. Items use `railItemClass`. */
export function SwipeRail({ className = "", children }: { className?: string; children: ReactNode }) {
  return (
    <ul className={`${className} ${railClass}`} onFocus={showFocusedItem}>
      {children}
    </ul>
  );
}
