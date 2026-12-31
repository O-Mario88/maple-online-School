import { useState } from 'react';

import { toast } from '@/lib/toast';

import { chipPage, electiveNote, electiveRefusal, subjectsOnMove, toggleSubject, type Wizard, type WizardPick } from './wizard';

export type { Wizard } from './wizard';

const clamp = (i: number, length: number) => Math.min(i, Math.max(length - 1, 0));
const next = (i: number, length: number) => (i + 1) % length;

/**
 * The wizard's choices: role, where the learner lives, the curriculum they study, class and subjects. Selects step to the next option on
 * each tap; a select with one option can't be tapped. Changing the class keeps only the subjects it offers and
 * ticks the compulsory ones a learner's class locks in.
 */
export function useOnboarding(w: Wizard) {
  const [role, setRole] = useState(w.fixedRole ?? w.roles[0].key);
  const [pick, setPick] = useState<WizardPick>(w.start);
  const [chips, setChips] = useState(0);

  const country = w.countries[clamp(pick.country, w.countries.length)];
  const curriculum = w.curricula[clamp(pick.curriculum, w.curricula.length)];
  const cls = curriculum.classes[clamp(pick.cls, curriculum.classes.length)];
  const page = chipPage(cls.subjects, chips, w.chipColumns);

  /** Moves to another curriculum or class, keeping the subjects the new class offers. */
  const move = (to: Omit<WizardPick, 'subjects'>) => {
    const c = w.curricula[clamp(to.curriculum, w.curricula.length)];
    const cls = c.classes[clamp(to.cls, c.classes.length)];
    setPick((p) => ({ ...to, subjects: subjectsOnMove(cls, p.subjects) }));
    setChips(0);
  };
  const stepper = (length: number, go: () => void) => (length > 1 ? go : undefined);

  return {
    role,
    roleFixed: w.fixedRole !== undefined,
    setRole: (key: string) => {
      if (w.fixedRole === undefined) setRole(key);
    },
    country,
    curriculum,
    grade: cls.name,
    subjects: pick.subjects,
    /** Every subject there is to choose: for a learner where the class has CBC rules, its electives. */
    offered: cls.subjects,
    /** What the class includes and how many electives to choose, for a learner where the class has CBC rules. */
    note: electiveNote(cls, pick.subjects),
    /** The subject chips on this page, and whether "Others" pages to more. */
    chips: page.shown,
    morePages: page.pages > 1,
    wideChips: w.chipColumns === 3,
    nextChips: () => setChips((p) => p + 1),
    pick: { ...pick, cls: clamp(pick.cls, curriculum.classes.length) },
    // Where the learner lives doesn't change what they study.
    nextCountry: stepper(w.countries.length, () => setPick((p) => ({ ...p, country: next(p.country, w.countries.length) }))),
    nextCurriculum: stepper(w.curricula.length, () => move({ ...pick, curriculum: next(pick.curriculum, w.curricula.length) })),
    nextGrade: stepper(curriculum.classes.length, () => move({ ...pick, cls: next(clamp(pick.cls, curriculum.classes.length), curriculum.classes.length) })),
    toggleSubject: (name: string) => {
      const refused = electiveRefusal(cls, pick.subjects, name);
      if (refused) return toast(refused);
      return setPick((p) => ({ ...p, subjects: toggleSubject(cls, p.subjects, name) }));
    },
    roleTitle: w.roles.find((r) => r.key === role)?.title ?? '',
  };
}

export type Onboarding = ReturnType<typeof useOnboarding>;
