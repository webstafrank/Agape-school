import { render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SwipeRail } from "./SwipeRail";

const original = Element.prototype.scrollIntoView;
const originalMatches = Element.prototype.matches;
beforeEach(() => {
  // jsdom doesn't track keyboard focus, so :focus-visible never matches there; plain focus stands in.
  Element.prototype.matches = function (selector: string) {
    return originalMatches.call(this, selector === ":focus-visible" ? ":focus" : selector);
  };
});
afterEach(() => {
  Element.prototype.scrollIntoView = original;
  Element.prototype.matches = originalMatches;
});

it("tabbing to a card scrolls that card into the rail", async () => {
  const scrolled: Element[] = [];
  Element.prototype.scrollIntoView = vi.fn(function (this: Element) {
    scrolled.push(this);
  });
  const { container } = render(
    <SwipeRail>
      <li>
        <a href="#one">One</a>
      </li>
      <li>
        <a href="#two">Two</a>
      </li>
    </SwipeRail>,
  );
  const user = userEvent.setup();
  await user.tab();
  await user.tab();
  expect(scrolled.at(-1)).toBe(container.querySelectorAll("li")[1]);
});
