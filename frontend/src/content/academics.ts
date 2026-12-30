/**
 * Academics copy: overview + one entry per school section.
 *
 * DRAFT: placeholder text based on Kenya's Competency-Based Curriculum
 * (CBC). The school must confirm learning areas, hours, and activities,
 * then set `draft: false`.
 *
 * Videos: each section page can play one muted, looping clip over its photo (`video`). Upload it to Cloudinary,
 * paste the versioned URL, and use the frame at 1s as the poster (`so_1,q_auto,w_1280` and `.jpg`).
 * A page without a video shows its photo. Clips may show pupils but never name them.
 */

import type { HeroVideo } from "@/lib/api";
import { photos, type Photo } from "./photos";

export type AcademicSection = {
  slug: "kindergarten" | "primary" | "junior-secondary";
  name: string;
  levels: string;
  ages: string;
  summary: string;
  intro: string;
  highlights: { title: string; text: string }[];
  learningAreas: string[];
  dayAtSchool: string;
  activities: string[];
  /** The shape of a school day, in order: shown as a timeline under "A day at school". */
  dayMoments: { title: string; text: string }[];
  /** Leads the section's page and stands for it on cards. */
  photo: Photo;
  /** Muted clip that plays over the photo on the section's page (optional). */
  video?: HeroVideo;
};

export const academicsOverview = {
  draft: true,
  title: "Academics",
  /** The overview banner's second button: jumps down to the three section cards. */
  sectionsJump: "Explore our sections",
  /** Copy shared by the three section pages (Kindergarten, Primary, Junior Secondary). */
  sectionPage: {
    introHeading: (name: string) => `Learning in ${name}`,
    ctaHeading: (name: string) => `Interested in ${name}?`,
    ctaBody: "Book a visit or start an application today.",
    cta: { label: "Start your application", href: "/admissions" },
    /** The banner's second button: jumps down to the learning areas. */
    jumpLabel: "See learning areas",
    glance: {
      heading: "At a glance",
      levels: "Levels",
      ages: "Ages",
      curriculum: "Curriculum",
      curriculumValue: "CBC",
      areas: "Learning areas",
    },
    visit: (name: string) => `Explore ${name}`,
    beyondHeading: "Beyond the classroom",
    journey: {
      heading: "The Agape journey",
      lead: "Three stages, one school: each builds on the last.",
      current: "You are here",
      stage: (n: number) => `Stage ${n}`,
    },
  },
  lead: "From first steps in Kindergarten to Junior Secondary, learning at Agape builds step by step — with caring teachers at every stage.",
  curriculum: {
    id: "curriculum",
    heading: "Our curriculum",
    text: "We follow Kenya's Competency-Based Curriculum (CBC), which develops knowledge, practical skills, and values together. Learners are assessed continuously, so teachers and parents can see progress throughout the year — not only at exam time.",
  },
  approach: {
    id: "approach",
    heading: "How we teach",
    items: [
      { title: "Small classes", text: "Teachers know every learner and can give individual attention." },
      { title: "Learning by doing", text: "Projects, experiments, and hands-on activities make lessons stick." },
      { title: "Partnership with parents", text: "Regular updates and meetings keep families involved." },
    ],
  },
};

export const academicSections: AcademicSection[] = [
  {
    slug: "kindergarten",
    photo: photos.kindergarten,
    name: "Kindergarten",
    levels: "Pre-Primary 1–2",
    ages: "Ages 4–5",
    summary: "Play-based learning that builds curiosity, early literacy and numeracy, and social confidence.",
    intro: "Our Kindergarten is a gentle, joyful first step into school. Through play, songs, stories, and hands-on activities, children build early literacy and numeracy, learn to share and work together, and grow in confidence.",
    highlights: [
      { title: "Learning through play", text: "Structured play builds language, thinking, and motor skills." },
      { title: "Safe and caring", text: "A warm environment with close supervision and routine." },
      { title: "Ready for Grade 1", text: "Children leave confident in early reading, writing, and counting." },
    ],
    learningAreas: [
      "Language Activities",
      "Mathematical Activities",
      "Environmental Activities",
      "Creative Activities",
      "Religious Education Activities",
    ],
    dayAtSchool: "A typical day mixes circle time, short focused lessons, outdoor play, creative activities, story time, and rest.",
    activities: ["Music and movement", "Art and craft", "Outdoor play", "Story time"],
    dayMoments: [
      { title: "Morning circle", text: "Greetings, songs, and a look at the day ahead." },
      { title: "Focused lessons", text: "Short sessions of early reading, writing, and number work." },
      { title: "Outdoor play", text: "Running, climbing, and games that build coordination." },
      { title: "Creative time", text: "Art, craft, music, and movement." },
      { title: "Story time and rest", text: "A calm close to the day." },
    ],
    // Owner's clip (2026-12-17). The poster is the frame at 1s.
    video: {
      id: 0,
      url: "https://res.cloudinary.com/njy6wgkg/video/upload/v1797493258/pp2vid.mp4",
      poster_url: "https://res.cloudinary.com/njy6wgkg/video/upload/so_1,q_auto,w_1280/v1797493258/pp2vid.jpg",
      alt_text: "Kindergarten pupils in green sports kit standing together outside the school",
    },
  },
  {
    slug: "primary",
    photo: photos.primary,
    name: "Primary",
    levels: "Grades 1–6",
    ages: "Ages 6–11",
    summary: "Strong foundations in reading, mathematics, science, and creative arts, with close teacher attention.",
    intro: "In Primary, learners build strong foundations in reading, writing, mathematics, and science, while discovering their talents in creative arts and sports. Teachers track each child's progress closely and keep parents informed.",
    highlights: [
      { title: "Strong foundations", text: "Daily focus on literacy and numeracy in Lower Primary." },
      { title: "Curious minds", text: "Science, projects, and practical work in Upper Primary." },
      { title: "Growing character", text: "Values, responsibility, and teamwork built into school life." },
    ],
    learningAreas: [
      "English",
      "Kiswahili",
      "Mathematics",
      "Science and Technology",
      "Agriculture and Nutrition",
      "Social Studies",
      "Creative Arts",
      "Religious Education",
    ],
    dayAtSchool: "Mornings focus on core subjects; afternoons include practical learning, creative arts, physical education, and clubs.",
    activities: ["Sports and athletics", "Music and drama", "Reading club", "Environmental club"],
    dayMoments: [
      { title: "Core subjects", text: "Mornings focus on English, Kiswahili, Mathematics, and Science." },
      { title: "Practical learning", text: "Projects, experiments, and hands-on work." },
      { title: "Creative arts and PE", text: "Music, art, drama, and physical education." },
      { title: "Clubs", text: "Afternoon clubs where learners follow their interests." },
    ],
    // Owner's clip (2026-12-17). The poster is the frame at 1s.
    video: {
      id: 0,
      url: "https://res.cloudinary.com/njy6wgkg/video/upload/v1797507919/primaryvid.mp4",
      poster_url: "https://res.cloudinary.com/njy6wgkg/video/upload/so_1,q_auto,w_1280/v1797507919/primaryvid.jpg",
      alt_text: "Primary pupils in scout uniforms standing together at a camp",
    },
  },
  {
    slug: "junior-secondary",
    photo: photos.juniorSecondary,
    name: "Junior Secondary",
    levels: "Grades 7–9",
    ages: "Ages 12–14",
    summary: "Deeper subject learning, practical skills, and mentorship that prepares learners for senior school.",
    intro: "Junior Secondary deepens subject knowledge and introduces pre-technical and practical skills. With mentorship and career guidance, learners grow in independence and prepare for the senior school pathway that suits them.",
    highlights: [
      { title: "Deeper learning", text: "Subject-specialist teaching across sciences, languages, and humanities." },
      { title: "Practical skills", text: "Pre-technical studies, agriculture, and project work." },
      { title: "Mentorship", text: "Guidance to help learners choose their senior school pathway." },
    ],
    learningAreas: [
      "English",
      "Kiswahili",
      "Mathematics",
      "Integrated Science",
      "Social Studies",
      "Pre-Technical Studies",
      "Agriculture and Nutrition",
      "Creative Arts and Sports",
      "Religious Education",
    ],
    dayAtSchool: "A structured timetable of specialist lessons, practical sessions, supervised study, and co-curricular activities.",
    activities: ["Science and technology club", "Debate and public speaking", "Sports teams", "Mentorship sessions"],
    dayMoments: [
      { title: "Specialist lessons", text: "Subject teachers across sciences, languages, and humanities." },
      { title: "Practical sessions", text: "Pre-technical studies, agriculture, and project work." },
      { title: "Supervised study", text: "Quiet time to revise and finish assignments." },
      { title: "Co-curricular activities", text: "Sports, clubs, and mentorship sessions." },
    ],
    // Owner's clip (2026-12-17). The poster is the frame at 1s.
    video: {
      id: 0,
      url: "https://res.cloudinary.com/njy6wgkg/video/upload/v1797507919/juniorvid.mp4",
      poster_url: "https://res.cloudinary.com/njy6wgkg/video/upload/so_1,q_auto,w_1280/v1797507919/juniorvid.jpg",
      alt_text: "Junior Secondary learners in sports kit talking with a teacher outside the school",
    },
  },
];

export function getAcademicSection(slug: string): AcademicSection | undefined {
  return academicSections.find((s) => s.slug === slug);
}
