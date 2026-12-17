import { useState } from 'react';

import type { Picture } from '@/components/picture';

import { type Feedback, nextMilestone, overall, type SkillTree, treeCounts } from '@/lib/progress';

/** A bundled picture, a remote one, or an icon tile. */
type Pic = Picture;

/** What the Skill Tree and its panels draw: the design build's sample, or a real build's figures from the API. */
export interface Progress {
  learner: string;
  termMastered: number;
  /** Points the share of skills mastered rose this month. */
  monthGain: number;
  curricula: readonly string[];
  subjects: readonly {
    name: string;
    short: string;
    done: number;
    total: number;
    color: string;
    icon?: Pic;
    tree: SkillTree;
    /** The card the tree leads down to: how the learner is doing, and what to do next. */
    feedback: Feedback;
  }[];
  /** Hours per day in each category, for the week and the month. */
  activity: {
    categories: readonly { label: string; color: string }[];
    days: readonly string[];
    week: readonly (readonly number[])[];
    month: readonly (readonly number[])[];
  };
  goals: readonly { title: string; done: number; total: number; unit: string; icon?: Pic; subject: number; node: string }[];
  achievements: readonly { title: string; sub: string; when: string; icon?: Pic }[];
  history: readonly { when: string; subject: string; title: string; score: string; minutes: number }[];
  trophy?: Pic;
  milestoneIcon?: Pic;
  /** Read by the learner's class teacher or parent: their name in the copy, and none of the learner's own actions. */
  readOnly?: boolean;
}
export type Subject = Progress['subjects'][number];
export type View = 'overview' | 'tree' | 'analytics' | 'history' | 'badges' | 'goals' | 'reports' | 'time';
export type PhoneTab = 'overview' | 'tree' | 'analytics';
/** A node on the tree: the root, a topic, or a key skill under a topic. */
export type Picked = { id: string; topic?: string };

/** The Learning Progress page: subject, the sidebar view, the chosen node and chart period. */
export function useProgress(p: Progress) {
  const [subjectIndex, setSubjectIndex] = useState(0);
  const [view, setView] = useState<View>('overview');
  const [phoneTab, setPhoneTab] = useState<PhoneTab>('tree');
  const [period, setPeriod] = useState<'week' | 'month'>('month');
  const [curriculum, setCurriculum] = useState(
    p.curricula[0] === 'O-Level Curriculum' ? 'Uganda CBC (Lower Secondary)' : p.curricula[0],
  );
  const [picked, setPicked] = useState<Picked | null>(null);
  const subject = p.subjects[subjectIndex];
  return {
    learner: p.learner,
    readOnly: Boolean(p.readOnly),
    subjects: p.subjects,
    subject,
    subjectIndex,
    setSubject: (i: number) => {
      setSubjectIndex(i);
      setPicked(null);
    },
    tree: subject.tree,
    counts: treeCounts(subject.tree),
    milestone: nextMilestone(subject.tree),
    totals: overall(p.subjects),
    view,
    setView,
    phoneTab,
    setPhoneTab,
    period,
    setPeriod,
    curriculum,
    setCurriculum,
    picked,
    pick: (x: Picked | null) => setPicked(x),
    /** Opens a goal's topic on its subject's tree. */
    openNode: (subjectAt: number, id: string) => {
      setSubjectIndex(subjectAt);
      setView('overview');
      setPhoneTab('tree');
      setPicked({ id });
    },
  };
}
export type ProgressState = ReturnType<typeof useProgress>;
