/**
 * Teach › Studio's own frame, as the approved design draws it: its menu, the source tabs and supported sources, the
 * Settings tab's options and the sidebar card's art. The sample draft lives in the mock; a real build reads the draft from
 * the Go API (studio-data.ts) and draws it in this frame.
 */
import { iconArt, type Picture } from '@/components/picture';
import { Maple } from '@/constants/maple';
import type { IconName } from '@/lib/icons';
import type { TeacherDest } from '@/lib/teacher-home';

export type SourceKey = 'file' | 'youtube' | 'classroom' | 'text' | 'paper';

export const STUDIO_FRAME = {
  /**
   * The page's words. Studio builds from Maple's own curriculum without AI, so the design says what happens in plain
   * words (owner's choice A, 15 Dec 2026; the design was updated to match, 17 Dec 2026).
   */
  words: {
    sideTitle: 'Subject Studio',
    title: 'Create a New Subject',
    subtitle: 'Choose a subject and class, and Maple builds a three-level draft from its curriculum.',
    how: [
      'Choose the subject and class level. Your own classes come first.',
      "Maple puts the curriculum's topics in order in three levels, one lesson for each topic, tagged with its competency.",
      'Add your file, link or notes, check everything, change what you like, then publish. Nothing goes live until you say so.',
    ],
    phoneTitle: 'Subject Studio',
    phoneSub: "Build a subject from Maple's curriculum in seconds.",
    processing: 'Building Your Draft',
    processingSub: "Maple builds the draft from its curriculum topics for the subject you chose.",
    building: 'Building your draft…',
    buildingSub: 'This takes a few seconds.',
    done: 'Draft ready to review!',
    reviewWaiting: 'Your draft appears here as soon as it is built.',
    reviewDone: "Your draft is built from Maple's curriculum. Edit the lessons, quizzes and settings before publishing.",
    search: 'Search documents, topics, or subjects...',
    /** Whether each build step shows the seconds it took. */
    times: false as boolean,
  },
  steps: [
    { label: 'Reading the curriculum topics...', phone: 'Reading topics...', at: 2 },
    { label: 'Putting the topics in order...', phone: 'Ordering topics...', at: 8 },
    { label: 'Splitting them into three levels...', phone: 'Making three levels...', at: 18 },
    { label: 'Making a lesson for each topic...', phone: 'Making lessons...', at: 32 },
    { label: 'Adding objectives and competency tags...', phone: 'Adding competency tags...', at: 45 },
    { label: 'Saving your draft...', phone: 'Done!', at: 58 },
  ] as { label: string; phone: string; at: number }[],
  sources: [
    { key: 'file', label: 'Upload File', icon: 'upload', color: Maple.blue },
    { key: 'youtube', label: 'YouTube Playlist', short: 'YouTube', icon: 'playFill', color: Maple.error },
    { key: 'classroom', label: 'Google Classroom', icon: 'people', color: Maple.successText },
    { key: 'text', label: 'Text / Paste', icon: 'notes', color: Maple.blue },
    { key: 'paper', label: 'Past Paper', icon: 'clipboard', color: Maple.blue },
  ] as { key: SourceKey; label: string; short?: string; icon: IconName; color: string }[],
  supported: [
    { label: 'PDF\nSyllabus', icon: 'notes', color: Maple.error },
    { label: 'Past Exam\nPapers', icon: 'clipboard', color: Maple.blue },
    { label: 'Worksheets', icon: 'notes', color: Maple.blue },
    { label: 'Textbooks', icon: 'book', color: Maple.successText },
    { label: 'Images', icon: 'gallery', color: Maple.warning },
  ] as { label: string; icon: IconName; color: string }[],
  linkSources: [
    { label: 'YouTube\nPlaylist', icon: 'playFill', color: Maple.error },
    { label: 'Google\nClassroom', icon: 'people', color: Maple.successText },
  ] as { label: string; icon: IconName; color: string }[],
  settings: [
    { label: 'Who can see it', options: ['Only me (draft)', 'My classes', 'Everyone on Maple'] },
    { label: 'Price', options: ['Free for my classes', 'UGX 25,000', 'UGX 50,000'] },
    { label: 'Pass mark for each quiz', options: ['50%', '60%', '70%'] },
  ] as { label: string; options: string[]; at?: number }[],
  nav: [
    { label: 'Create New', icon: 'edit', go: '/teach/studio' },
    { label: 'My Subjects', icon: 'book', go: '/teach/course-editor' },
    { label: 'Imported Content', icon: 'upload', go: '/learn/library' },
    { label: 'Question Bank', icon: 'clipboard', go: '/teach/studio' },
    { label: 'Templates', icon: 'columns', go: '/teach/studio' },
    { label: 'Competency Tags', icon: 'flag', go: '/teach/studio' },
    { label: 'Drafts', icon: 'notes', go: '/teach/course-editor' },
    { label: 'Published Subjects', icon: 'check', go: '/teach/storefront' },
    { label: 'Settings', icon: 'settings', go: '/teach/studio' },
  ] as { label: string; icon: IconName; go: TeacherDest }[],
  /** The sidebar card's art, drawn as the design draws it: sparkle tiles. */
  robot: iconArt('sparkle', 'blue') as Picture,
  spark: iconArt('sparkle', 'blue') as Picture,
};

/** The sidebar card: what Studio does, beside its art. */
export const STUDIO_PROMO = {
  robot: STUDIO_FRAME.robot,
  spark: STUDIO_FRAME.spark,
  title: "Build a subject\nfrom Maple's\ncurriculum in seconds.",
  points: ['Every topic in order', 'Three levels', 'Competency tags', 'Your files, links and notes', 'Edit before you publish'],
};
