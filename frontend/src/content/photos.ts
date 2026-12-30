/**
 * Still photos for page layouts, all frames of the school's own published clips (the home clip and
 * the three section clips), so nothing here shows a child the site does not already show.
 *
 * If a clip is ever taken down (e.g. a parent withdraws consent), remove its stills here too.
 * Photos an admin approves in the gallery are never listed here; they come from the API.
 * Left out on purpose: the costume-dance scene in the home clip (children in little clothing).
 * Alt text describes the scene and never names a child.
 */

export type Photo = {
  src: string;
  alt: string;
  /** Tailwind object-position class that keeps faces in frame when the photo is cropped. */
  focus?: string;
  /** Tailwind scale + origin that trims an empty edge (the assembly's sandy foreground), for photo and clip alike. */
  zoom?: string;
};

const CLIPS = "https://res.cloudinary.com/njy6wgkg/video/upload";
/** The frame `second` seconds into a clip, at most 1600px wide. */
const still = (second: number, clip: string) => `${CLIPS}/so_${second},q_auto,w_1600,c_limit/${clip}.jpg`;

/**
 * The home hero: a 4:3 window on the lakeside line-up whose sides fall in the gaps between children,
 * so nobody is cut. Photo and clip are cropped alike by Cloudinary, so they line up exactly; the frame
 * that shows them is 4:3 too (`Hero`). Seconds 6 to 9.4, forwards then backwards, so the loop has no
 * jump. The rest of the clip is left out: a white flash between scenes, scenes that crop badly, and
 * the costume dance (children in little clothing). 0.3 MB instead of 8.3 MB.
 */
const LAKESIDE = "v1797368358/herovid";
const HERO_WINDOW = "c_crop,g_north_west,x_0.4,y_0.07,w_0.58,h_0.773";
export const heroMedia = {
  photo: {
    src: `${CLIPS}/so_6,${HERO_WINDOW}/q_auto,w_1600,c_limit/${LAKESIDE}.jpg`,
    alt: "Pupils in green sports kit lined up on the school field, with the lake behind them",
  } satisfies Photo as Photo,
  clipUrl: `${CLIPS}/so_6,eo_9.4/${HERO_WINDOW}/e_boomerang/q_auto,w_1280,c_limit,ac_none/${LAKESIDE}.mp4`,
};

export const photos = {
  assembly: {
    src: still(1, "v1797368358/herovid"),
    alt: "The whole school gathered outside for assembly, under the trees between the classrooms",
    zoom: "scale-[1.12] origin-[30%_20%]",
  },
  lakeside: {
    src: still(6, "v1797368358/herovid"),
    alt: "Pupils in green sports kit lined up on the school field, with the lake behind them",
  },
  football: {
    src: still(14.5, "v1797368358/herovid"),
    alt: "The school football team in yellow kit in front of a painted classroom wall",
  },
  scouts: {
    src: still(18, "v1797368358/herovid"),
    alt: "A row of boys in scout uniform with green scarves, standing together at a camp",
  },
  graduates: {
    src: still(5, "v1797493258/pp2vid"),
    alt: "Pupils in red school sweaters, some in graduation caps, posing together for a studio photo",
    focus: "object-[55%_0%]",
  },
  kindergarten: {
    src: still(1, "v1797493258/pp2vid"),
    alt: "Kindergarten pupils in green sports kit standing together outside, with green hills behind",
  },
  primary: {
    src: still(1, "v1797507919/primaryvid"),
    alt: "Primary pupils in scout uniforms and green berets standing together at a camp",
  },
  juniorSecondary: {
    src: still(1, "v1797507919/juniorvid"),
    alt: "Junior Secondary learners in sports kit gathered around a teacher outside a classroom",
  },
} satisfies Record<string, Photo>;
