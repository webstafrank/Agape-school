/**
 * Writes a new query string for the page being shown, without a navigation.
 *
 * Use it for filters kept in the URL (lists). In Next 16.2, `router.replace()` to the same
 * path with only a new query is a silent no-op after a hard load that already had a query
 * string (reload, shared link), which froze every list filter. The native History API is the
 * documented way to do this (docs: "Linking and Navigating", Native History API): Next keeps
 * `useSearchParams` in sync with `history.replaceState`. Replace, not push: changing a filter
 * should not fill Back with every intermediate state. Real page changes keep router.push.
 *
 * `pathWithQuery` is a same-origin path such as "/portal/bursar/expenses?method=cash".
 */
export function replaceSearch(pathWithQuery: string): void {
  if (!pathWithQuery.startsWith("/") || pathWithQuery.startsWith("//")) {
    throw new Error(`replaceSearch needs a same-origin path, got "${pathWithQuery}"`);
  }
  // null, as in the docs: Next fills in its own router state and syncs useSearchParams.
  window.history.replaceState(null, "", pathWithQuery);
}
