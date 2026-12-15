import type { Metadata } from "next";
import { AdmissionsCta } from "@/components/AdmissionsCta";
import { Hero } from "@/components/Hero";
import { LifeAtAgape } from "@/components/LifeAtAgape";
import { SectionsIntro } from "@/components/SectionsIntro";
import { homeHero } from "@/content/home";
import { lifeAtAgape } from "@/content/slides";
import { getGallery, getHeroVideos, type GalleryItem, type HeroVideo } from "@/lib/api";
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

/** The admin's hero clips; the school's default clip when there are none or the API is down. */
async function loadHeroVideos(): Promise<HeroVideo[]> {
  try {
    const chosen = await getHeroVideos();
    if (chosen.length > 0) return chosen;
  } catch {
    // The home page must never fail because the API is down: fall back to the default clip.
  }
  return [homeHero.defaultVideo];
}

export default async function Home() {
  const [gallery, heroVideos] = await Promise.all([loadGallery(), loadHeroVideos()]);
  const slides = homeSlides(gallery, lifeAtAgape.slides);

  return (
    <>
      <Hero videos={heroVideos} />
      <LifeAtAgape slides={slides} />
      <SectionsIntro />
      <AdmissionsCta joinPrevious />
    </>
  );
}
