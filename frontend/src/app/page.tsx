import type { Metadata } from "next";
import { AdmissionsCta } from "@/components/AdmissionsCta";
import { Hero } from "@/components/Hero";
import { LifeAtAgape } from "@/components/LifeAtAgape";
import { SectionsIntro } from "@/components/SectionsIntro";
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

async function loadHeroVideos(): Promise<HeroVideo[]> {
  try {
    return await getHeroVideos();
  } catch {
    // No videos is a normal state: the hero shows its colour alone.
    return [];
  }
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
