"use client";

import { useSyncExternalStore } from "react";
import { AUTH_EVENT, isLoggedIn } from "./api";

function subscribe(onChange: () => void) {
  window.addEventListener(AUTH_EVENT, onChange); // this tab signed in or out
  window.addEventListener("storage", onChange); // another tab did
  return () => {
    window.removeEventListener(AUTH_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/**
 * Whether this browser holds a session. A display hint only (the backend decides access).
 * False on the server and at hydration, since tokens live in localStorage.
 */
export function useSignedIn(): boolean {
  return useSyncExternalStore(subscribe, isLoggedIn, () => false);
}
