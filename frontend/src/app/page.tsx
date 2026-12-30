import type { Metadata } from "next";
import { AdmissionsCta } from "@/components/AdmissionsCta";
import { Hero } from "@/components/Hero";
import { LifeAtAgape } from "@/components/LifeAtAgape";
import { MeaningOfAgape } from "@/components/MeaningOfAgape";
import { SectionsIntro } from "@/components/SectionsIntro";
import { homeHero } from "@/content/home";
import { photos } from "@/content/photos";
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
  const gallery = await loadGallery();
  const slides = homeSlides(gallery, lifeAtAgape.slides);

  return (
    <>
      {/* Always the school's own hero clip (owner decision); admin-chosen hero clips are not used here. */}
      <Hero video={homeHero.video} />
      <SectionsIntro />
      <MeaningOfAgape />
      <LifeAtAgape slides={slides} />
      <AdmissionsCta photo={photos.graduates} />
    </>
  );
}
