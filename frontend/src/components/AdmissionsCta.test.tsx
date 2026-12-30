import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { admissionsCta } from "@/content/home";
import { photos } from "@/content/photos";
import { AdmissionsCta } from "./AdmissionsCta";

describe("AdmissionsCta", () => {
  it.each([
    ["without a photo", undefined, 0],
    ["with a photo", photos.graduates, 1],
  ])("%s: is a named region with its link", (_, photo, images) => {
    render(<AdmissionsCta photo={photo} />);
    expect(screen.getByRole("region", { name: admissionsCta.heading })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: admissionsCta.cta.label })).toHaveAttribute("href", admissionsCta.cta.href);
    expect(screen.queryAllByRole("img")).toHaveLength(images);
  });
});
