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
