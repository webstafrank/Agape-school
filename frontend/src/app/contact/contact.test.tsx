import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { contact } from "@/content/contact";
import { site } from "@/content/site";
import ContactPage, { metadata } from "./page";

describe("Contact page", () => {
  it("shows phone, email, and address as actionable links", () => {
    render(<ContactPage />);
    const details = screen.getByRole("region", { name: "Contact details" });
    expect(within(details).getByRole("link", { name: /Call us/ })).toHaveAttribute(
      "href",
      `tel:${site.contact.phone.replace(/\s/g, "")}`,
    );
    expect(within(details).getByRole("link", { name: /Email us/ })).toHaveAttribute("href", `mailto:${site.contact.email}`);
    const visit = within(details).getByRole("link", { name: /Visit us/ });
    expect(visit).toHaveAttribute("target", "_blank");
    expect(visit).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("lets a long email address wrap instead of pushing its card off a phone screen", () => {
    // Regression: at 375px the email card overflowed the page. A grid item is as wide as its
    // longest word unless min-w-0, and the value needs to be allowed to break anywhere.
    render(<ContactPage />);
    const email = screen.getByRole("link", { name: /Email us/ });
    expect(email.firstElementChild!.className).toMatch(/(^|\s)min-w-0(\s|$)/);
    expect(within(email).getByText(site.contact.email).className).toContain("[overflow-wrap:anywhere]");
  });

  it("embeds a lazy-loaded Google map for the configured location", () => {
    render(<ContactPage />);
    const map = screen.getByTitle(`Map showing ${site.name}`);
    expect(map).toHaveAttribute("src", `https://www.google.com/maps?q=${encodeURIComponent(contact.map.query)}&output=embed`);
    expect(map).toHaveAttribute("loading", "lazy");
    expect(screen.getByRole("link", { name: /Get directions/ })).toHaveAttribute(
      "href",
      expect.stringContaining("google.com/maps/dir/"),
    );
  });

  it("lists office hours and links to admissions", () => {
    render(<ContactPage />);
    for (const h of contact.hours.items) expect(screen.getByText(h.days)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: contact.admissionsPrompt.linkLabel })).toHaveAttribute("href", "/admissions");
  });

  it("has canonical and social metadata", () => {
    expect(metadata).toMatchObject({ title: "Contact us", alternates: { canonical: "/contact" } });
  });
});
