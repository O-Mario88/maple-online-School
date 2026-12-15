/** The learner's Explore & Learn page sample data — aligned natively with Uganda NCDC (P4–S6). */
import { type Curriculum, type Goal, offeringSize } from '@/features/learner/explore/explore';
import type { ExploreCategory, ExploreCourse, ExploreLive, ExploreSubject } from '@/features/learner/explore/explore-data';

import { photos } from './photos';

export const NOW = '2026-10-31T10:30';
/** Sample builds show the reminder bell. */
export const canRemind = true;

type SampleCourse = Omit<ExploreCourse, 'href' | 'badge' | 'size' | 'popularity' | 'lessons' | 'learners' | 'photo' | 'face'> & {
  lessons: number;
  learners: number;
  photo: number;
  face: number;
};

const LOWER = 'Lower Secondary (S1–S4)';
const PRIMARY = 'Primary (P4–P7 · Maple CBC)';
const ADVANCED = 'Advanced Secondary (S5–S6)';

const course = (c: SampleCourse): ExploreCourse => ({
  ...c,
  popularity: c.learners,
  badge: `NCDC • ${c.level}`,
  size: offeringSize(c.kind, c.lessons),
  href:
    c.kind === 'Past Papers'
      ? '/learn/past-papers'
      : c.kind === 'Live Classes'
        ? '/learn/live'
        : c.kind === 'Practice'
          ? `/learn/paper?id=${c.id}`
          : `/learn/course?id=${c.id}`,
});

export const catalogue: readonly ExploreCourse[] = [
  // Lower Secondary (S1–S4 · Official Uganda NCDC Competency-Based Curriculum)
  course({ id: 'x1', title: 'S3 Mathematics: Quadratic Equations & Functions', kind: 'Subjects', curriculum: LOWER, subject: 'Mathematics', level: 'S3', teacher: 'Mr. James Kato', rating: 4.8, learners: 12_400, progress: 0.42, lessons: 36, photo: photos.explore[0], face: photos.exploreTeachers[0], assignedBy: 'Mr. Daniel Ssempala', added: '2026-09-02' }),
  course({ id: 'x2', title: 'S4 Biology: Genetics & Evolution', kind: 'Subjects', curriculum: LOWER, subject: 'Biology', level: 'S4', teacher: 'Dr. Grace Njeri', rating: 4.8, learners: 9_800, progress: 0.15, lessons: 28, photo: photos.explore[3], face: photos.exploreTeachers[3], assignedBy: 'Ms. Grace Atim', added: '2026-09-10' }),
  course({ id: 'x3', title: 'S3 English: Formal Writing & Comprehension', kind: 'Subjects', curriculum: LOWER, subject: 'English', level: 'S3', teacher: 'Ms. Aisha Bello', rating: 4.9, learners: 8_700, progress: 0, lessons: 24, photo: photos.explore[1], face: photos.exploreTeachers[1] }),
  course({ id: 'x4', title: 'S3 Physics: Linear & Non-Linear Motion', kind: 'Subjects', curriculum: LOWER, subject: 'Physics', level: 'S3', teacher: 'Mr. Peter Okiror', rating: 4.7, learners: 7_900, progress: 0, lessons: 30, photo: photos.explore[5], face: photos.exploreTeachers[5] }),
  course({ id: 'x5', title: 'UNEB UCE Chemistry Past Papers (NCDC Constructs)', kind: 'Past Papers', curriculum: LOWER, subject: 'Chemistry', level: 'S4', teacher: 'Maple Editorial Team', rating: 4.7, learners: 15_200, progress: 0, lessons: 22, photo: photos.explore[2], face: photos.exploreTeachers[2], added: '2026-10-27' }),
  course({ id: 'x6', title: 'S4 Chemistry Revision Bootcamp (40-min Periods)', kind: 'Live Classes', curriculum: LOWER, subject: 'Chemistry', level: 'S4', teacher: 'Dr. Ruth Namusoke', rating: 4.8, learners: 4_100, progress: 0, lessons: 12, photo: photos.explore[4], face: photos.exploreTeachers[4] }),
  course({ id: 'x7', title: 'S3 Mathematics Foundation & Applied Exercises', kind: 'Practice', curriculum: LOWER, subject: 'Mathematics', level: 'S3', teacher: 'Maple Practice', rating: 4.6, learners: 11_300, progress: 0, lessons: 400, photo: photos.explore[6], face: photos.exploreTeachers[6], assignedBy: 'Mr. Daniel Ssempala', added: '2026-10-29' }),
  course({ id: 'x13', title: 'S3 Chemistry: Acids, Bases & Salts', kind: 'Subjects', curriculum: LOWER, subject: 'Chemistry', level: 'S3', teacher: 'Dr. Ruth Namusoke', rating: 4.9, learners: 7_400, progress: 0, lessons: 27, photo: photos.explore[4], face: photos.exploreTeachers[4], assignedBy: 'Ms. Grace Atim', added: '2026-10-30' }),
  course({ id: 'x14', title: 'UNEB UCE Physics Past Papers (2015–2025)', kind: 'Past Papers', curriculum: LOWER, subject: 'Physics', level: 'S4', teacher: 'Maple Editorial Team', rating: 4.8, learners: 13_900, progress: 0, lessons: 22, photo: photos.explore[2], face: photos.exploreTeachers[2], added: '2026-10-28' }),
  course({ id: 'x15', title: 'S3 Geography: Map Reading & Fieldwork', kind: 'Subjects', curriculum: LOWER, subject: 'Geography', level: 'S3', teacher: 'Ms. Esther Akello', rating: 4.7, learners: 6_800, progress: 0, lessons: 26, photo: photos.explore[7], face: photos.exploreTeachers[1], added: '2026-10-29' }),
  course({ id: 'x16', title: 'S2 Biology: Cells, Tissues & Nutrition', kind: 'Subjects', curriculum: LOWER, subject: 'Biology', level: 'S2', teacher: 'Ms. Grace Atim', rating: 4.8, learners: 9_100, progress: 0, lessons: 24, photo: photos.explore[3], face: photos.exploreTeachers[3], assignedBy: 'Ms. Grace Atim', added: '2026-10-12' }),
  course({ id: 'x17', title: 'S1 Mathematics: Number Bases & Integers', kind: 'Subjects', curriculum: LOWER, subject: 'Mathematics', level: 'S1', teacher: 'Mr. James Kato', rating: 4.8, learners: 6_400, progress: 0, lessons: 20, photo: photos.explore[0], face: photos.exploreTeachers[0], added: '2026-10-30' }),
  course({ id: 'x18', title: 'S4 Physics Practical Skills (NCDC Lab)', kind: 'Live Classes', curriculum: LOWER, subject: 'Physics', level: 'S4', teacher: 'Mr. Isaac Mugisha', rating: 4.7, learners: 3_200, progress: 0, lessons: 10, photo: photos.explore[5], face: photos.exploreTeachers[5], assignedBy: 'Mr. Isaac Mugisha', added: '2026-10-26' }),
  course({ id: 'x19', title: 'UNEB UCE Biology Past Papers (2015–2025)', kind: 'Past Papers', curriculum: LOWER, subject: 'Biology', level: 'S4', teacher: 'Maple Editorial Team', rating: 4.7, learners: 12_100, progress: 0, lessons: 22, photo: photos.explore[2], face: photos.exploreTeachers[2], assignedBy: 'Ms. Grace Atim', added: '2026-09-20' }),
  course({ id: 'x20', title: 'S4 Mathematics: Vectors & Matrices', kind: 'Subjects', curriculum: LOWER, subject: 'Mathematics', level: 'S4', teacher: 'Mr. James Kato', rating: 4.9, learners: 8_300, progress: 0, lessons: 32, photo: photos.explore[0], face: photos.exploreTeachers[0], assignedBy: 'Mr. Daniel Ssempala', added: '2026-10-25' }),
  course({ id: 'x21', title: 'S3 History & Political Education: East Africa', kind: 'Subjects', curriculum: LOWER, subject: 'History', level: 'S3', teacher: 'Mr. Joseph Mugisha', rating: 4.6, learners: 5_200, progress: 0, lessons: 24, photo: photos.explore[7], face: photos.exploreTeachers[7], added: '2026-08-30' }),
  course({ id: 'x22', title: 'S3 ICT: Electronic Spreadsheets & Databases', kind: 'Subjects', curriculum: LOWER, subject: 'ICT', level: 'S3', teacher: 'Ms. Brenda Nansubuga', rating: 4.6, learners: 5_800, progress: 0, lessons: 22, photo: photos.explore[5], face: photos.exploreTeachers[3], added: '2026-10-29' }),

  // Primary (P4–P7 · Maple CBC Adaptation)
  course({ id: 'x8', title: 'P7 Mathematics: PLE Fractions, Ratios & Graphs', kind: 'Subjects', curriculum: PRIMARY, subject: 'Mathematics', level: 'P7', teacher: 'Mr. Daniel Ssempala', rating: 4.9, learners: 10_600, progress: 0, lessons: 34, photo: photos.explore[0], face: photos.exploreTeachers[0], added: '2026-10-28' }),
  course({ id: 'x9', title: 'P6 Integrated Science: Matter, Energy & Plants', kind: 'Subjects', curriculum: PRIMARY, subject: 'Integrated Science', level: 'P6', teacher: 'Ms. Grace Atim', rating: 4.8, learners: 7_400, progress: 0, lessons: 26, photo: photos.explore[3], face: photos.exploreTeachers[3], added: '2026-10-26' }),
  course({ id: 'x10', title: 'P7 English: PLE Comprehension & Letter Writing', kind: 'Subjects', curriculum: PRIMARY, subject: 'English', level: 'P7', teacher: 'Mrs. Harriet Akello', rating: 4.9, learners: 8_900, progress: 0, lessons: 24, photo: photos.explore[1], face: photos.exploreTeachers[1], added: '2026-10-27' }),
  course({ id: 'x23', title: 'P5 Social Studies: Physical Features of Uganda', kind: 'Subjects', curriculum: PRIMARY, subject: 'Social Studies', level: 'P5', teacher: 'Ms. Esther Akello', rating: 4.7, learners: 5_100, progress: 0, lessons: 20, photo: photos.explore[7], face: photos.exploreTeachers[7], added: '2026-10-25' }),
  course({ id: 'x24', title: 'UNEB PLE Mathematics Past Papers (2018–2025)', kind: 'Past Papers', curriculum: PRIMARY, subject: 'Mathematics', level: 'P7', teacher: 'Maple Editorial Team', rating: 4.8, learners: 11_200, progress: 0, lessons: 16, photo: photos.explore[2], face: photos.exploreTeachers[2], added: '2026-10-29' }),

  // Advanced Secondary (S5–S6 · UNEB UACE)
  course({ id: 'x11', title: 'S5 Physics (PCM): Mechanics, Waves & Fields', kind: 'Subjects', curriculum: ADVANCED, subject: 'Physics', level: 'S5', teacher: 'Mr. Isaac Mugisha', rating: 4.8, learners: 4_900, progress: 0, lessons: 34, photo: photos.explore[5], face: photos.exploreTeachers[5], added: '2026-10-27' }),
  course({ id: 'x12', title: 'S6 Chemistry (PCB/BCM): Physical & Organic Chemistry', kind: 'Subjects', curriculum: ADVANCED, subject: 'Chemistry', level: 'S6', teacher: 'Dr. Ruth Namusoke', rating: 4.9, learners: 4_300, progress: 0, lessons: 32, photo: photos.explore[4], face: photos.exploreTeachers[4], added: '2026-10-28' }),
];

export const curricula: readonly Curriculum[] = [LOWER, PRIMARY, ADVANCED];
export const myCurriculum: Curriculum = LOWER;
/** Weakest subjects first, from the progress map. */
export const weakest: readonly string[] = ['English', 'Physics', 'Chemistry'];

export const categories: readonly ExploreCategory[] = [
  { kind: 'Subjects', icon: 'book', tone: 'blue', note: 'NCDC subjects by class', href: '/learn/subjects' },
  { kind: 'Past Papers', icon: 'clipboard', tone: 'purple', note: 'UNEB PLE, UCE & UACE', href: '/learn/past-papers' },
  { kind: 'Live Classes', icon: 'live', tone: 'red', note: '40-min NCDC periods', href: '/learn/live' },
  { kind: 'Shorts', icon: 'play', tone: 'orange', note: '60-sec topic recaps', href: '/learn/shorts' },
  { kind: 'Practice', icon: 'timer', tone: 'green', note: 'Foundation & Applied', href: '/learn/paper' },
  { kind: 'Library', icon: 'library', tone: 'grey', note: 'NCDC books & notes', href: '/learn/library' },
];

export const subjects: readonly ExploreSubject[] = [
  { name: 'Mathematics', icon: 'chart', tone: 'blue' },
  { name: 'English', icon: 'book', tone: 'purple' },
  { name: 'Biology', icon: 'sparkle', tone: 'green' },
  { name: 'Chemistry', icon: 'layers', tone: 'orange' },
  { name: 'Physics', icon: 'live', tone: 'red' },
  { name: 'History', icon: 'clock', tone: 'grey' },
];

export const goals: readonly Goal[] = [
  { id: 'g1', label: 'Complete 1 S3 NCDC lesson', done: true },
  { id: 'g2', label: 'Practise 10 Foundation/Applied items', done: true },
  { id: 'g3', label: 'Join a 40-min live period', done: false },
];

export const sessions: readonly ExploreLive[] = [
  { id: 'l1', title: 'S3 Mathematics · Quadratic Equations (Period 2)', subject: 'Mathematics', teacher: 'Mr. James Kato', start: '2026-10-31T10:00', minutes: 40, photo: photos.homeLive[0], attendees: 248 },
  { id: 'l2', title: 'S4 Biology · Genetics & Monohybrid Crosses', subject: 'Biology', teacher: 'Dr. Grace Njeri', start: '2026-10-31T14:00', minutes: 40, photo: photos.homeLive[1], attendees: 0 },
  { id: 'l3', title: 'S3 English · Formal Writing Clinic', subject: 'English', teacher: 'Ms. Aisha Bello', start: '2026-10-31T16:00', minutes: 40, photo: photos.homeLive[2], attendees: 0 },
  { id: 'l4', title: 'S3 Chemistry · Acids, Bases & Salts', subject: 'Chemistry', teacher: 'Dr. Ruth Namusoke', start: '2026-11-01T09:00', minutes: 40, photo: photos.homeLive[3], attendees: 0 },
  { id: 'l5', title: 'S3 Physics · Linear Motion Graphs', subject: 'Physics', teacher: 'Mr. Peter Okiror', start: '2026-10-31T08:00', minutes: 40, photo: photos.homeLive[4], attendees: 0 },
];
