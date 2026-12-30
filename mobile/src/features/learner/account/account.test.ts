import type { components } from '@/lib/api/schema';

import { wizardFromApi } from '@/features/auth/onboarding/wizard';
import { learnerAccount } from '@/mock/learner-account';

import { accountFromApi, accountFromSample, gradeLabel, gradeWindow, settingsWith, setupChoiceFor, studyTimeKey } from './account';

type LearnerAccount = components['schemas']['LearnerAccount'];
type Programme = components['schemas']['Programme'];

const subject = (id: number, name: string) => ({ id, code: name.slice(0, 3).toUpperCase(), name, compulsory: true });

const uganda: Programme = {
  country: 'UG',
  tracks: [
    {
      id: 1,
      name: 'NCDC',
      rules: [],
      sources: [],
      levels: [
        {
          id: 2,
          name: 'Primary',
          curriculum: null, sources: [], assessment: null,
          classes: [
            { id: 9, name: 'P6', grade: 6, subjects: [subject(21, 'English'), subject(22, 'Mathematics')] },
            { id: 10, name: 'P7', grade: 7, subjects: [subject(21, 'English'), subject(22, 'Mathematics'), subject(23, 'Integrated Science')] },
          ],
        },
      ],
    },
  ],
};

const wizard = wizardFromApi(
  { role: 'student', setup: { country: 'UG', track_id: 1, class_level_id: 10, subject_ids: [22, 23] }, countries: [{ code: 'UG', name: 'Uganda' }], home_countries: [{ code: 'UG', name: 'Uganda' }], school_offerings: [], school_class: null, arranged_alternatives: [] },
  [uganda],
);

const account: LearnerAccount = {
  full_name: 'Daniel Okello',
  school: 'Kampala Hill School',
  learner_id: 'MLP-UG-2026-004812',
  guardian: 'Grace Namukasa (mother)',
  phone: '•••• 418',
  daily_goal_minutes: 30,
  study_time: 'after_school',
  settings: { low_data: true, wifi_only_downloads: true, study_reminders: false, squad_leaderboard: true, sms_from_teachers: false },
};

describe('the learner account from the API', () => {
  it("draws the design's sections on the account and its set-up", () => {
    const a = accountFromApi(account, wizard);
    expect(a.name).toBe('Daniel Okello');
    expect(a.grade).toBe('P7');
    expect(a.grades).toEqual(['P6', 'P7']);
    expect(a.curriculum).toBe('NCDC · Uganda');
    expect(a.subjects).toEqual(['English', 'Mathematics', 'Integrated Science']);
    expect(a.chosen).toEqual(['Mathematics', 'Integrated Science']);
    expect(a.records).toEqual([
      { label: 'School', value: 'Kampala Hill School' },
      { label: 'Learner ID', value: 'MLP-UG-2026-004812' },
      { label: 'Guardian', value: 'Grace Namukasa (mother)' },
      { label: 'Phone', value: '•••• 418' },
    ]);
    expect(a.goal).toBe(30);
    expect(a.studyTime).toBe('After school');
  });

  it("shows the design's five switches as the learner set them, and leaves out the data request", () => {
    const a = accountFromApi(account, wizard);
    expect(a.settings).toEqual([
      { key: 'low_data', label: 'Low-data mode', detail: 'Audio and whiteboard only in live classes', on: true },
      { key: 'wifi_only_downloads', label: 'Download lessons on Wi-Fi only', detail: 'Saves your mobile data', on: true },
      { key: 'study_reminders', label: 'Study reminders', detail: 'A nudge at your study time', on: false },
      { key: 'squad_leaderboard', label: 'Show me on squad leaderboards', detail: 'Squad mates see your weekly points', on: true },
      { key: 'sms_from_teachers', label: 'Messages from teachers by SMS', detail: 'When you have no internet', on: false },
    ]);
    expect(a.canAskForData).toBe(false);
  });

  it('saves every switch with the one the learner flipped', () => {
    expect(settingsWith(account.settings, 'study_reminders', true)).toEqual({ ...account.settings, study_reminders: true });
  });

  it('shows only the records the school holds, and nothing picked before the learner picks', () => {
    const a = accountFromApi({ ...account, school: null, learner_id: null, guardian: null, phone: null, daily_goal_minutes: null, study_time: null }, wizard);
    expect(a.records).toEqual([]);
    expect(a.goal).toBeNull();
    expect(a.studyTime).toBeNull();
  });

  it('ticks no class or subjects before the learner saves a set-up', () => {
    const a = accountFromApi(account, wizard, false);
    expect(a.grade).toBeNull();
    expect(a.grades).toEqual(['P6', 'P7']);
    // The subjects are the class's, so none until a class is chosen.
    expect(a.subjects).toEqual([]);
    expect(a.chosen).toEqual([]);
  });

  it('offers no class or subjects when Maple has no curriculum for the learner', () => {
    const a = accountFromApi(account, null);
    expect(a.grade).toBeNull();
    expect(a.grades).toEqual([]);
    expect(a.subjects).toEqual([]);
    expect(a.curriculum).toBe('');
  });
});

describe('saving the learner account', () => {
  it('moves the set-up to another class, keeping the subjects it offers', () => {
    expect(setupChoiceFor(wizard, 'P6', ['Mathematics', 'Integrated Science'])).toEqual({ home_country: 'UG', country: 'UG', track_id: 1, class_level_id: 9, subject_ids: [22] });
  });

  it('has no set-up to save without a curriculum or a known class', () => {
    expect(setupChoiceFor(null, 'P6', [])).toBeNull();
    expect(setupChoiceFor(wizard, 'S1', [])).toBeNull();
  });

  it('names the study time as the API does', () => {
    expect(studyTimeKey('After school')).toBe('after_school');
    expect(studyTimeKey('Lunchtime')).toBeNull();
  });
});

describe('the sample learner account', () => {
  it("keeps the design's records, switches and data request", () => {
    const a = accountFromSample(learnerAccount);
    expect(a.grade).toBe('S3');
    expect(a.records.map((r) => r.label)).toEqual(['School', 'Learner ID', 'Guardian', 'Phone']);
    expect(a.settings).toHaveLength(5);
    expect(a.canAskForData).toBe(true);
    expect(a.studyTime).toBe('After school');
  });
});

describe('the classes the profile offers', () => {
  const all = ['P4', 'P5', 'P6', 'P7', 'S1', 'S2', 'S3', 'S4', 'S5', 'S6'];

  it('offers five classes as the design does: the one before the learner\'s, theirs and the next three', () => {
    expect(gradeWindow(all, 'P6')).toEqual(['P5', 'P6', 'P7', 'S1', 'S2']);
    expect(gradeWindow(all, 'S3')).toEqual(['S2', 'S3', 'S4', 'S5', 'S6']);
  });

  it('keeps five at the ends of the list, and the first five before a class is chosen', () => {
    expect(gradeWindow(all, 'S6')).toEqual(['S2', 'S3', 'S4', 'S5', 'S6']);
    expect(gradeWindow(all, 'P4')).toEqual(['P4', 'P5', 'P6', 'P7', 'S1']);
    expect(gradeWindow(all, null)).toEqual(['P4', 'P5', 'P6', 'P7', 'S1']);
  });

  it('spells out the primary classes as the design does, and keeps the senior ones short', () => {
    expect(gradeLabel('P6')).toBe('Primary 6');
    expect(gradeLabel('S1')).toBe('S1');
    expect(gradeLabel('Primary 6')).toBe('Primary 6');
  });
});
