"use client";

import { useEffect, useRef } from "react";
import { portalShell } from "@/content/portal";
import { registerUnsavedWork } from "@/lib/leaveGuard";

/**
 * While `dirty` is true, asks before anything throws typed work away: closing or
 * reloading the tab (beforeunload), in-app links (caught in the capture phase, before
 * Next's Link handler runs), and page-wide actions such as Log out (leaveGuard).
 * Same behaviour as the staff results table, packaged for reuse.
 */
export function useUnsavedGuard(dirty: boolean, message: string = portalShell.leaveUnsaved) {
  const dirtyRef = useRef(dirty);
  useEffect(() => {
    dirtyRef.current = dirty;
  }, [dirty]);

  useEffect(() => registerUnsavedWork(() => dirtyRef.current), []);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = ""; // older browsers only show the prompt with this set
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (!dirtyRef.current || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = (e.target as Element | null)?.closest?.("a[href]");
      if (!(link instanceof HTMLAnchorElement) || link.target === "_blank" || link.hasAttribute("download")) return;
      const url = new URL(link.href, window.location.href);
      if (url.origin !== window.location.origin) return; // leaving the site: beforeunload asks
      if (url.pathname === window.location.pathname && url.search === window.location.search) return;
      if (window.confirm(message)) {
        dirtyRef.current = false;
        return;
      }
      e.preventDefault();
      e.stopPropagation();
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [message]);
}
