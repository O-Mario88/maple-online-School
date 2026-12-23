import { router } from 'expo-router';
import { useState } from 'react';

import { Body, Button, Card, Chip, ChipRow, Field, KeyValue, PageColumns, ToggleRow } from '@/components/ui';
import { LanguageMenu } from '@/components/shell/LanguageMenu';
import { useAuth } from '@/lib/auth/auth-context';
import { toast } from '@/lib/toast';

import { type AccountView, gradeLabel, type SwitchKey } from './account';

export const ACCOUNT_SECTIONS = ['profile', 'preferences', 'settings'] as const;
export type AccountSection = (typeof ACCOUNT_SECTIONS)[number];
export const SECTION_LABELS: Readonly<Record<AccountSection, string>> = { profile: 'Profile', preferences: 'Learning Preferences', settings: 'Settings' };

const MIN_NAME = 2;

export interface ProfileSave {
  name: string;
  grade: string | null;
}

export interface PreferencesSave {
  subjects: readonly string[];
  goal: number;
  studyTime: string;
}

interface SectionProps<T> {
  a: AccountView;
  busy?: boolean;
  onSave: (changes: T) => void;
}

/** Name and class can be changed here; what the school's records hold is shown, when there is any. */
export function ProfileSection({ a, busy = false, onSave }: SectionProps<ProfileSave>) {
  const [name, setName] = useState(a.name);
  const [grade, setGrade] = useState(a.grade);
  // What the school holds sits in the rail beside the learner's own details, as on the Accounting page.
  const fromSchool =
    a.records.length > 0 ? (
      <Card title="From your school" subtitle="Ask your school to change these" icon="school">
        <KeyValue items={a.records} />
      </Card>
    ) : null;
  return (
    <PageColumns rail={fromSchool}>
      <Card title="About you" icon="person">
        <Field label="Your name" value={name} onChangeText={setName} autoCapitalize="words" />
        {a.grades.length > 0 ? (
          <ChipRow>
            {a.grades.map((g) => (
              <Chip key={g} label={gradeLabel(g)} selected={g === grade} onPress={() => setGrade(g)} />
            ))}
          </ChipRow>
        ) : null}
        <Button label={busy ? 'Saving…' : 'Save changes'} icon="check" disabled={busy || name.trim().length < MIN_NAME} onPress={() => onSave({ name: name.trim(), grade })} />
      </Card>
    </PageColumns>
  );
}

/** Curriculum, subjects, a daily goal and the time of day the learner likes to study. */
export function PreferencesSection({ a, busy = false, onSave }: SectionProps<PreferencesSave>) {
  const [subjects, setSubjects] = useState<readonly string[]>(a.chosen);
  const [goal, setGoal] = useState(a.goal);
  const [time, setTime] = useState(a.studyTime);
  const flip = (s: string) => setSubjects((cur) => (cur.includes(s) ? cur.filter((x) => x !== s) : [...cur, s]));
  const needsSubject = a.subjects.length > 0 && subjects.length === 0;
  return (
    <>
      {a.curriculum ? (
        <Card title="Curriculum" subtitle={a.curriculum} icon="map">
          {a.subjects.length > 0 ? (
            <ChipRow>
              {a.subjects.map((s) => (
                <Chip key={s} label={s} selected={subjects.includes(s)} onPress={() => flip(s)} />
              ))}
            </ChipRow>
          ) : (
            <Body muted>Choose your class under Profile to pick your subjects.</Body>
          )}
        </Card>
      ) : null}
      <Card title="Daily goal" subtitle="Minutes of study a day" icon="timer">
        <ChipRow>
          {a.goals.map((g) => (
            <Chip key={g} label={`${g} min`} selected={g === goal} onPress={() => setGoal(g)} />
          ))}
        </ChipRow>
      </Card>
      <Card title="When you like to study" icon="clock">
        <ChipRow>
          {a.studyTimes.map((t) => (
            <Chip key={t} label={t} selected={t === time} onPress={() => setTime(t)} />
          ))}
        </ChipRow>
      </Card>
      <Card title="Language" icon="globe">
        <LanguageMenu>
          <Chip label="English · change" />
        </LanguageMenu>
      </Card>
      <Button
        label={busy ? 'Saving…' : 'Save preferences'}
        icon="check"
        disabled={busy || needsSubject || goal === null || time === null}
        onPress={() => {
          if (goal !== null && time !== null) onSave({ subjects, goal, studyTime: time });
        }}
      />
    </>
  );
}

/** Data, reminders and privacy switches, plus signing out. With onSwitch, each switch is saved as it is flipped. */
export function SettingsSection({ a, onSwitch }: { a: AccountView; onSwitch?: (key: SwitchKey, on: boolean) => void }) {
  const { signOut } = useAuth();
  return (
    <>
      {a.settings.length > 0 ? (
        <Card title="Settings" icon="settings">
          {a.settings.map((s) => (
            <ToggleRow key={s.label} label={s.label} detail={s.detail} initial={s.on} value={onSwitch ? s.on : undefined} onChange={onSwitch ? (on) => onSwitch(s.key, on) : undefined} />
          ))}
        </Card>
      ) : null}
      <Card title="Your data" icon="lock">
        <Button label="Read the Privacy Policy" variant="secondary" onPress={() => router.push('/privacy')} />
        {a.canAskForData ? <Button label="Ask for a copy of my data" variant="secondary" onPress={() => router.push('/report-concern')} /> : null}
      </Card>
      <Button label="Sign out" icon="logout" variant="danger" onPress={() => signOut().catch(() => toast('Could not sign out. Check your connection and try again.'))} />
    </>
  );
}
