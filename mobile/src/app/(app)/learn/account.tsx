import { router, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { Button, Chip, ChipRow, EmptyState, Loading, Screen } from '@/components/ui';
import { useSaveSetup, useSetupWizard } from '@/features/auth/onboarding/setup-api';
import { type AccountView, accountFromApi, accountFromSample, DAILY_GOALS, type DailyGoal, settingsWith, setupChoiceFor, studyTimeKey, type SwitchKey } from '@/features/learner/account/account';
import { useLearnerAccount, useSaveAccount, useSaveSwitches } from '@/features/learner/account/account-api';
import {
  ACCOUNT_SECTIONS,
  type AccountSection,
  PreferencesSection,
  type PreferencesSave,
  ProfileSection,
  type ProfileSave,
  SECTION_LABELS,
  SettingsSection,
} from '@/features/learner/account/AccountSections';
import { PreviewScreen } from '@/features/preview/PreviewScreen';
import { mockData } from '@/lib/mock';
import { toast } from '@/lib/toast';

const SUBTITLE = 'Your Maple account';

const isSection = (v: unknown): v is AccountSection => ACCOUNT_SECTIONS.some((s) => s === v);
const isGoal = (g: number): g is DailyGoal => DAILY_GOALS.some((x) => x === g);

interface TabsProps {
  current: AccountSection;
  a: AccountView;
  busy?: boolean;
  onSaveProfile: (p: ProfileSave) => void;
  onSavePreferences: (p: PreferencesSave) => void;
  onSwitch?: (key: SwitchKey, on: boolean) => void;
}

/** The three tabs of the design, one section each (?section=). */
function AccountTabs({ current, a, busy, onSaveProfile, onSavePreferences, onSwitch }: TabsProps) {
  return (
    <>
      <ChipRow>
        {ACCOUNT_SECTIONS.map((s) => (
          <Chip key={s} label={SECTION_LABELS[s]} selected={s === current} onPress={() => router.setParams({ section: s })} />
        ))}
      </ChipRow>
      {current === 'profile' ? <ProfileSection a={a} busy={busy} onSave={onSaveProfile} /> : null}
      {current === 'preferences' ? <PreferencesSection a={a} busy={busy} onSave={onSavePreferences} /> : null}
      {current === 'settings' ? <SettingsSection a={a} onSwitch={onSwitch} /> : null}
    </>
  );
}

const sameSubjects = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((s) => b.includes(s));

/** A real build: the account from the API, its class and subjects saved as the learner's set-up. */
function LiveAccount({ current }: { current: AccountSection }) {
  const account = useLearnerAccount();
  const setup = useSetupWizard(true);
  const saveAccount = useSaveAccount();
  const saveSetup = useSaveSetup();
  const saveSwitches = useSaveSwitches(toast);
  const wizard = setup.status === 'ready' && setup.wizard.countries.length > 0 ? setup.wizard : null;
  const view = account.data && setup.status === 'ready' ? accountFromApi(account.data, wizard, setup.saved) : null;
  const busy = saveAccount.busy || saveSetup.busy;

  /** Saves the class with the subjects it offers; false after telling the learner why it failed. */
  const saveClass = async (grade: string, subjects: readonly string[]) => {
    const choice = setupChoiceFor(wizard, grade, subjects);
    if (!choice) return true;
    const saved = await saveSetup.submit(choice);
    if (saved.status === 'failed') toast(saved.error.message);
    return saved.status !== 'failed';
  };

  const onSaveProfile = async ({ name, grade }: ProfileSave) => {
    if (!account.data || !view) return;
    const saved = await saveAccount.submit({ full_name: name, daily_goal_minutes: account.data.daily_goal_minutes, study_time: account.data.study_time });
    if (saved.status === 'failed') return toast(saved.error.message);
    if (saved.status === 'ignored') return;
    if (grade && grade !== view.grade && !(await saveClass(grade, view.chosen))) return;
    toast('Profile saved.');
  };

  const onSavePreferences = async ({ subjects, goal, studyTime }: PreferencesSave) => {
    const time = studyTimeKey(studyTime);
    if (!account.data || !view || !isGoal(goal) || !time) return;
    if (view.grade && !sameSubjects(subjects, view.chosen) && !(await saveClass(view.grade, subjects))) return;
    const saved = await saveAccount.submit({ full_name: account.data.full_name, daily_goal_minutes: goal, study_time: time });
    if (saved.status === 'failed') return toast(saved.error.message);
    if (saved.status === 'done') toast('Preferences saved.');
  };

  const onSwitch = (key: SwitchKey, on: boolean) => {
    if (account.data) saveSwitches.mutate(settingsWith(account.data.settings, key, on));
  };

  const failed = account.isError || setup.status === 'failed';
  const retry = () => {
    void account.refetch();
    if (setup.status === 'failed') setup.retry();
  };
  return (
    <Screen back title={SECTION_LABELS[current]} subtitle={SUBTITLE} width="wide">
      {view ? <AccountTabs current={current} a={view} busy={busy} onSaveProfile={onSaveProfile} onSavePreferences={onSavePreferences} onSwitch={onSwitch} /> : null}
      {!view && !failed ? <Loading label="Loading your account" /> : null}
      {failed ? <EmptyState icon="alert" title="Your account didn’t load" body="Check your connection and try again." action={<Button label="Try again" variant="secondary" onPress={retry} />} /> : null}
    </Screen>
  );
}

/** The learner's account: Profile, Learning Preferences and Settings, one tab each (?section=). */
export default function AccountScreen() {
  const { section } = useLocalSearchParams<{ section?: string }>();
  const current: AccountSection = isSection(section) ? section : 'profile';
  const sample = useMemo(() => mockData(), []);
  return sample ? (
    <PreviewScreen back title={SECTION_LABELS[current]} subtitle={SUBTITLE}>
      {(m) => (
        <AccountTabs
          current={current}
          a={accountFromSample(m.learner.learnerAccount)}
          onSaveProfile={() => toast('Profile saved.')}
          onSavePreferences={() => toast('Preferences saved. Your home page will follow them.')}
        />
      )}
    </PreviewScreen>
  ) : <LiveAccount current={current} />;
}
