import type { Metadata } from "next";
import { AdmissionsCta } from "@/components/AdmissionsCta";
import { Hero } from "@/components/Hero";
import { LifeAtAgape } from "@/components/LifeAtAgape";
import { SectionsIntro } from "@/components/SectionsIntro";
import { lifeAtAgape } from "@/content/slides";
import { getGallery, type GalleryItem } from "@/lib/api";
import { homeSlides } from "@/lib/slides";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

// Newly approved gallery photos reach the slider within a minute, without a redeploy.
export const revalidate = 60;

async function loadGallery(): Promise<GalleryItem[] | null> {
  try {
    return await getGallery("photo");
  } catch {
    // The home page must never fail because the gallery API is down.
    return null;
  }
}

export default async function Home() {
  const slides = homeSlides(await loadGallery(), lifeAtAgape.slides);

  return (
    <>
      <Hero />
      <LifeAtAgape slides={slides} />
      <SectionsIntro />
      <AdmissionsCta />
    </>
  );
}
