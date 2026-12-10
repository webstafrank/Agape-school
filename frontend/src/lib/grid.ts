/**
 * Column spans that leave no empty slot in a public card grid of 2 columns (sm) and 3 columns
 * (lg, laid on 6 tracks): the cards in the last row share its width. Pair with
 * `sm:grid-cols-2 lg:grid-cols-6` on the list.
 *
 * Five values: 3 + 2 on large screens, 2 + 2 + 1 (full width) on tablets.
 */
export function fillLastRow(i: number, n: number): string {
  const lgRest = n % 3;
  const inLastLgRow = lgRest > 0 && i >= n - lgRest;
  const lg = inLastLgRow ? (lgRest === 1 ? "lg:col-span-6" : "lg:col-span-3") : "lg:col-span-2";
  const sm = n % 2 === 1 && i === n - 1 ? "sm:col-span-2" : "";
  return `${sm} ${lg}`.trim();
}
