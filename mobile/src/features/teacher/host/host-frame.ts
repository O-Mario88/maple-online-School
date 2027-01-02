/**
 * Teach › Host's own frame, as the approved design draws it: its tools menu and the shape of the page's data. The
 * sample class lives in the mock; a real build reads the session from the Go API (host-data.ts) and draws it in this
 * frame. The parts that need a live-class service (video, the shared PDF, chat, quizzes, comprehension, breakout
 * rooms) are null in real builds until one is connected.
 */
import type { ReactNode } from 'react';

import type { Picture } from '@/components/picture';
import type { IconName } from '@/lib/icons';

export type HostToolKey =
  | 'Whiteboard'
  | 'Slides / PDF'
  | 'Screen Share'
  | 'Media (Video)'
  | 'Activities'
  | 'Pulse Quiz'
  | 'Breakout Rooms'
  | 'Class Tools'
  | 'Settings';

export interface HostMaterial {
  id: string;
  title: string;
  kind: 'pdf' | 'pro' | 'video';
  color: string;
  /** Real builds: where the file opens. */
  url?: string;
}

export interface HostStudentTile {
  id: string;
  name: string;
  /** Their own picture, or none: the tile then shows their initials. */
  photo?: Picture;
  muted?: boolean;
  /** Whether Maple knows the learner's microphone is on; a real class runs on Teams, which tells Maple nothing of it. */
  micKnown?: boolean;
  /** The learner's parent or guardian asked for their video to stay off in live classes. */
  videoOff?: boolean;
}

export interface HostQuizOption {
  letter: 'A' | 'B' | 'C' | 'D';
  formula: string;
  correct?: boolean;
}

export interface HostChatMsg {
  id: string;
  name: string;
  time: string;
  text: string;
  photo: Picture;
}

export interface HostPdf {
  filename: string;
  page: number;
  totalPages: number;
  heading: string;
  prompt: string;
  equation: string;
  steps: string[];
}

export interface HostPulseQuiz {
  durationSeconds: number;
  question: string;
  options: HostQuizOption[];
}

export interface HostComprehension {
  percent: number;
  legend: { label: string; color: string }[];
  bars: { h: number; color: string }[];
}

/** A real session's start and end, in milliseconds. closed is one its teacher ended early. */
export interface HostTime {
  readonly startsAt: number;
  readonly endsAt: number;
  readonly closed: boolean;
}

export interface HostClock {
  readonly label: 'LIVE' | 'STARTS IN' | 'ENDED';
  readonly seconds: number;
}

/** What the console's clock says at now: how long until the session starts, how long it has run, or how long it ran. */
export function hostClock({ startsAt, endsAt, closed }: HostTime, now: number): HostClock {
  const seconds = (ms: number) => Math.max(0, Math.floor(ms / 1000));
  if (now < startsAt && !closed) return { label: 'STARTS IN', seconds: seconds(startsAt - now) };
  if (closed || now >= endsAt) return { label: 'ENDED', seconds: seconds(endsAt - startsAt) };
  return { label: 'LIVE', seconds: seconds(now - startsAt) };
}

/** Everything the host console draws. */
export interface HostPage {
  sessionId: string;
  course: string;
  topic: string;
  elapsedSeconds: number;
  /** Real builds: when the session starts and ends, in milliseconds. The sample is always live. */
  time?: HostTime;
  studentsCount: number;
  coTeachersCount: number;
  teacherVideo: Picture | null;
  nav: { label: HostToolKey; icon: IconName }[];
  materials: HostMaterial[];
  pdf: HostPdf | null;
  studentTiles: HostStudentTile[];
  /** The student who asked about step 2 in chat, offered Allow Draw. */
  drawStudentId?: string;
  othersCount: number;
  pulseQuiz: HostPulseQuiz | null;
  comprehension: HostComprehension | null;
  breakoutRooms: { id: string; name: string; students: number }[] | null;
  chat: HostChatMsg[] | null;
}

/** What a part that needs a live-class service says in a real build. */
export const HOST_NOT_CONNECTED = 'Available once live classes are connected to Maple.';

/** The pulse quiz's length when the page has no quiz of its own. */
export const HOST_QUIZ_SECONDS = 15;

export const HOST_NAV: HostPage['nav'] = [
  { label: 'Whiteboard', icon: 'edit' },
  { label: 'Slides / PDF', icon: 'notes' },
  { label: 'Screen Share', icon: 'screen' },
  { label: 'Media (Video)', icon: 'video' },
  { label: 'Activities', icon: 'clipboard' },
  { label: 'Pulse Quiz', icon: 'heart' },
  { label: 'Breakout Rooms', icon: 'people' },
  { label: 'Class Tools', icon: 'code' },
  { label: 'Settings', icon: 'settings' },
];

/** A real class's Pulse Quiz: its clock, launching the question on the card, and what the card holds. */
export interface HostQuiz {
  seconds: number;
  running: boolean;
  launch: () => void;
  body: ReactNode;
}

/** What a real build hands the design: the session's own actions. */
export interface HostLive {
  /** Copies the session's room link. */
  invite: () => void;
  /** Opens the session's class room. */
  openRoom: () => void;
  /** Opens one of the lesson's files. */
  present: (material: HostMaterial) => void;
  /** The class's questions, where they are drawn. */
  quiz?: HostQuiz;
  /** Ends the class and closes its room; true when it saved. */
  endClass: () => Promise<boolean>;
}

/** The End Class question's body: the sample's words, or what ending a real session does. */
export const hostEndBody = (h: HostPage, live?: HostLive): string =>
  live
    ? `This closes the room for everyone in it. The lesson completes when its recording of 30 minutes or more is posted.`
    : `All ${h.studentsCount} students leave the room. The recording, chat and transcript are saved to Class Materials.`;
