/** Sample data for the learner's Video Lessons page: the recorded lessons of Daniel's S3 classes, the only ones a learner sees, with what each chalkboard shows, who uploaded it and how it is used. Illustrative. */
import type { Recording } from '@/features/learner/lessons/recordings';
import type { VideoLessonItem } from '@/features/learner/lessons/videoLessons';

import { photos } from './photos';

const m = (s: number) => s * 60;

const lessons: readonly VideoLessonItem[] = [
  { id: 'vl-m1', n: 1, title: 'Introduction to Quadratic Equations', subject: 'Mathematics', level: 'S3', topic: 'Quadratic Equations', seconds: 842, watched: 842, added: '2026-09-02', lastWatched: '2026-09-20', mine: true, board: 'x² + 5x + 6', uploader: 'Mr. James Kato', views: 18_420, rating: 4.9, likes: 2_140, comments: 186 },
  { id: 'vl-m2', n: 2, title: 'Factorising Quadratic Expressions', subject: 'Mathematics', level: 'S3', topic: 'Quadratic Equations', seconds: 965, watched: 965, added: '2026-09-09', lastWatched: '2026-10-02', mine: true, board: '(x + 2)(x + 3)', uploader: 'Mr. James Kato', views: 14_970, rating: 4.8, likes: 1_820, comments: 132 },
  { id: 'vl-m3', n: 3, title: 'Quadratic Functions – Graphs and Properties', subject: 'Mathematics', level: 'S3', topic: 'Quadratic Equations', seconds: 1458, watched: 756, added: '2026-09-16', lastWatched: '2026-10-30', mine: true, board: 'y = x²', uploader: 'Mr. James Kato', views: 12_400, rating: 4.8, likes: 1_560, comments: 98 },
  { id: 'vl-m4', n: 4, title: 'Solving Quadratic Equations (Applied Problems)', subject: 'Mathematics', level: 'S3', topic: 'Quadratic Equations', seconds: 1120, watched: 0, added: '2026-09-23', mine: true, board: 'ax² + bx + c = 0', uploader: 'Mr. James Kato', views: 11_830, rating: 4.9, likes: 1_490, comments: 121 },
  { id: 'vl-m5', n: 5, title: 'Pythagoras’ Theorem & Right-Angled Triangles', subject: 'Mathematics', level: 'S3', topic: 'Length and Area Properties of Two-Dimensional Geometrical Figures', seconds: 1267, watched: 0, added: '2026-09-30', mine: true, board: 'a² + b² = c²', uploader: 'Ms. Esther Akello', views: 9_640, rating: 4.7, likes: 1_105, comments: 74 },
  { id: 'vl-m6', n: 6, title: 'Trigonometric Ratios (Sine, Cosine, Tangent)', subject: 'Mathematics', level: 'S3', topic: 'Trigonometry 1', seconds: 1233, watched: 0, added: '2026-10-07', mine: true, board: 'sin θ = opp / hyp', uploader: 'Mr. James Kato', views: 10_210, rating: 4.8, likes: 1_230, comments: 87 },
  { id: 'vl-m7', n: 7, title: 'Graphs of Trigonometric Functions', subject: 'Mathematics', level: 'S3', topic: 'Trigonometry 2', seconds: 1571, watched: 0, added: '2026-10-14', mine: true, board: 'y = sin x', uploader: 'Mr. James Kato', views: 7_380, rating: 4.7, likes: 860, comments: 52 },
  { id: 'vl-m8', n: 8, title: 'Coordinate Geometry – Equation of a Line', subject: 'Mathematics', level: 'S3', topic: 'Equation of a Straight Line', seconds: 1165, watched: 0, added: '2026-10-21', mine: true, board: '(x₁, y₁)  (x₂, y₂)', uploader: 'Ms. Esther Akello', views: 6_920, rating: 4.6, likes: 740, comments: 41 },
  { id: 'vl-m9', n: 9, title: 'Circle Properties & Chord Theorems', subject: 'Mathematics', level: 'S3', topic: 'Circle Properties', seconds: 1334, watched: 0, added: '2026-10-24', mine: true, board: 'A = πr²', uploader: 'Ms. Esther Akello', views: 5_870, rating: 4.7, likes: 690, comments: 36 },
  { id: 'vl-m10', n: 10, title: 'Mensuration – Surface Area and Volume', subject: 'Mathematics', level: 'S3', topic: 'Nets, Areas and Volumes of Solids', seconds: 1430, watched: 0, added: '2026-10-27', mine: true, board: 'V = l × w × h', uploader: 'Mr. James Kato', views: 4_960, rating: 4.6, likes: 580, comments: 29 },
  { id: 'vl-m11', n: 11, title: 'Fractions, Ratios & Proportions (PLE Prep)', subject: 'Mathematics', level: 'S3', topic: 'Ratio and Proportion', seconds: m(22), watched: 0, added: '2026-10-29', mine: true, board: '3/4 = 0.75 = 75%', uploader: 'Mr. Daniel Ssempala', views: 3_410, rating: 4.8, likes: 420, comments: 22 },
  { id: 'vl-m12', n: 12, title: 'Matrices & Transformations', subject: 'Mathematics', level: 'S3', topic: 'Matrices', seconds: m(18), watched: 0, added: '2026-10-30', mine: true, board: 'det(A) = ad − bc', uploader: 'Mr. James Kato', views: 2_180, rating: 4.9, likes: 310, comments: 18 },
  // The lesson page's sample (learner-lesson.ts) and the lesson after it, the newest of his maths class.
  { id: 'vl-m13', n: 13, title: 'Completing the square', subject: 'Mathematics', level: 'S3', topic: 'Quadratic Equations', seconds: m(18), watched: m(18), added: '2026-11-02', lastWatched: '2026-11-03', mine: true, board: 'x² + 6x + 9 = (x + 3)²', uploader: 'Mr. James Kato', views: 1_940, rating: 4.8, likes: 260, comments: 15 },
  { id: 'vl-m14', n: 14, title: 'Solving Quadratic Equations', subject: 'Mathematics', level: 'S3', topic: 'Quadratic Equations', seconds: 760, watched: 0, added: '2026-11-03', mine: true, board: 'x² + 6x − 7 = 0', uploader: 'Mr. James Kato', views: 1_210, rating: 4.8, likes: 170, comments: 9 },
  { id: 'vl-p1', n: 1, title: 'Linear & Non-Linear Motion', subject: 'Physics', level: 'S3', topic: 'Linear and Non-linear Motion', seconds: m(21), watched: m(9), added: '2026-10-05', lastWatched: '2026-10-28', mine: true, board: 'v = u + at', uploader: 'Mr. Isaac Mugisha', views: 9_120, rating: 4.7, likes: 980, comments: 64 },
  { id: 'vl-p2', n: 2, title: 'Work, Energy and Power', subject: 'Physics', level: 'S3', topic: 'Work, Energy and Power', seconds: m(19), watched: 0, added: '2026-10-19', mine: true, board: 'W = F × d', uploader: 'Mr. Isaac Mugisha', views: 6_430, rating: 4.6, likes: 702, comments: 38 },
  { id: 'vl-c1', n: 2, title: 'Acids, Bases and Salts', subject: 'Chemistry', level: 'S3', topic: 'Acids and Alkalis', seconds: m(24), watched: 0, added: '2026-10-31', mine: true, board: 'HCl + NaOH → NaCl + H₂O', uploader: 'Dr. Ruth Namusoke', views: 8_760, rating: 4.9, likes: 1_120, comments: 91 },
  { id: 'vl-c2', n: 1, title: 'The Mole Concept and Molar Mass', subject: 'Chemistry', level: 'S3', topic: 'Formulae, Stoichiometry and Mole Concept', seconds: m(17), watched: m(17), added: '2026-09-21', lastWatched: '2026-10-01', mine: true, board: 'n = m / M', uploader: 'Dr. Ruth Namusoke', views: 7_310, rating: 4.7, likes: 830, comments: 47 },
  { id: 'vl-b1', n: 1, title: 'Respiration & Gaseous Exchange', subject: 'Biology', level: 'S3', topic: 'Aerobic and Anaerobic Respiration', seconds: m(20), watched: m(20), added: '2026-09-28', lastWatched: '2026-10-15', mine: true, board: 'C₆H₁₂O₆ + 6O₂ → 6CO₂ + 6H₂O', uploader: 'Ms. Grace Atim', views: 10_840, rating: 4.8, likes: 1_310, comments: 102 },
  { id: 'vl-b2', n: 2, title: 'Human Cell Structure', subject: 'Biology', level: 'S3', topic: 'Cells', seconds: 1330, watched: 0, added: '2026-11-01', mine: true, board: 'Cell → Tissue → Organ', uploader: 'Ms. Grace Atim', views: 2_640, rating: 4.7, likes: 310, comments: 21 },
  { id: 'vl-e1', n: 1, title: 'Formal Letters, Reports & Summaries', subject: 'English', level: 'S3', topic: 'Formal Writing', seconds: m(16), watched: 0, added: '2026-10-26', mine: true, board: 'Purpose → Evidence → Summary', uploader: 'Ms. Aisha Bello', views: 5_230, rating: 4.8, likes: 610, comments: 44 },
];

/** Video lessons that were live classes first, so their recording is in both places and its place is one. */
const wereLive = ['vl-p1', 'vl-b1', 'vl-c1'];

/** A live class whose recording his teacher took down after he had begun it. */
const takenDown = { title: 'Photosynthesis Revision', subject: 'Biology', seconds: m(41), watched: m(12), added: '2026-09-24' };

/** Who teaches his S3 classes (learner-home.ts). */
const TEACHER: Readonly<Record<string, string>> = { Mathematics: 'Ms. Achieng', Physics: 'Ms. Achieng', Biology: 'Ms. Nambasa', Chemistry: 'Ms. Nambasa', English: 'Mr. Okello' };

const held = (key: string, title: string, subject: string, day: string, seconds: number, watched = 0, available = true): Recording => ({
  key,
  title,
  subject,
  teacher: TEACHER[subject],
  held_at: `${day}T09:00:00+03:00`,
  seconds,
  watched,
  done: watched >= seconds,
  available,
  locked: false,
  lesson: null,
  url: null,
});

const CAMP = 'UNEB UCE Mathematics Construct Prep';
/** The bootcamp's sessions so far, a week apart (live-hub.ts names the eighth). */
const camp = ['2026-08-31', '2026-09-07', '2026-09-14', '2026-09-21', '2026-09-28', '2026-10-05', '2026-10-12', '2026-10-19'].map((day, i) =>
  held(`camp-${i + 1}`, `${CAMP}: ${i === 7 ? 'S3–S4 Mathematics · UCE Construct Prep' : `Session ${i + 1}`}`, 'Mathematics', day, m(40)),
);

/** Daniel's recorded live classes, newest first: this week's, his bootcamp's, those kept as video lessons and the one taken down. */
const recordings: readonly Recording[] = [
  held('tue-math', 'Simultaneous Equations', 'Mathematics', '2026-10-20', m(40)),
  held('tue-eng', 'Formal Letters & Reports', 'English', '2026-10-20', m(40)),
  ...camp,
  ...lessons.filter((l) => wereLive.includes(l.id)).map((l) => held(l.id, l.title, l.subject, l.added, l.seconds, l.watched)),
  held('taken-down', takenDown.title, takenDown.subject, takenDown.added, takenDown.seconds, takenDown.watched, false),
].sort((a, b) => b.held_at.localeCompare(a.held_at));

export const videoHub = {
  recordings,
  wereLive,
  takenDown,
  hero: photos.liveHub.hero,
  lessons,
  subjects: ['Mathematics', 'Physics', 'Chemistry', 'Biology', 'English'],
  /** The levels of the lessons, as the real page lists them. */
  levels: [{ value: 'S3', label: 'S3' }],
  /** What the learner downloaded or saved to watch later, to start with. */
  downloaded: ['vl-m1', 'vl-m2'],
  later: ['vl-m6', 'vl-c1'],
};
