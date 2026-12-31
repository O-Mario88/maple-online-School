/**
 * School admin › Onboarding in real builds: the design's own School Onboarding wizard (OnboardingDesk on a desk,
 * OnboardingPhone on a phone) on the school's onboarding from the Go API. Step one saves the school's details,
 * logo and banner (and creates the school for a verified school account that has none), step two records the
 * curriculum template, step three uploads the students or teachers for review in the Roster Manager or imports the
 * classes, step four records the chosen plan, and step five asks each learner's parent to pay
 * for the learner's own plan from their phone. While the page loads, or when it doesn't, the frame stays and says so.
 */
import { useQueryClient } from '@tanstack/react-query';
import { type Href, router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { Button, ErrorText, Loading, Screen, useShell } from '@/components/ui';
import { SchoolDesk } from '@/features/portal/PortalFrame';
import { uploadPicture } from '@/features/school/profile/profile-api';
import { useOnboarding, useOnboardingActions } from '@/features/school/onboarding/onboarding-api';
import { type NewPictures, onboardingFromApi, profileBody, stepsDone } from '@/features/school/onboarding/onboarding-data';
import { ONBOARDING_NAV } from '@/features/school/onboarding/onboarding-words';
import type { PictureKind } from '@/features/school/onboarding/OnboardingParts';
import { type OnboardingLive, OnboardingDesk, OnboardingPhone } from '@/features/school/onboarding/OnboardingViews';
import { api, API_URL } from '@/lib/api/client';
import { useMe } from '@/lib/auth/auth-context';
import { csv } from '@/lib/files/csv';
import { saveCsv } from '@/lib/files/save-csv';
import { useUnreadCount } from '@/lib/inbox/queries';
import { pickUpload } from '@/lib/pick-file';
import { adminMe } from '@/lib/school/admin-me';
import { useRosterActions } from '@/lib/school/roster-import-queries';
import { type PlansDesk, useLearnerPlans } from '@/lib/school/learner-plans';
import { templateCsv } from '@/lib/school/roster-import';
import { toast } from '@/lib/toast';

const SEARCH = 'Search for anything...';
const PICTURES = '.png,.jpg,.jpeg,.webp';
const SHEETS = '.csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const NO_PICKER = 'Choosing a file works in the web app for now.';
const SCHOOL_FIRST = 'Save step 1 first: Maple needs your school before the rest.';
const SAVE_FAILED = 'Couldn’t save the file. Please try again.';
const CLAIM_LATER = 'Claiming teachers’ existing class spaces isn’t available yet.';
/** Before step one makes the school there is nobody to list. */
const NO_SCHOOL_YET: PlansDesk = {
  page: { currency: 'UGX', closed: '', plans: [], learners: [] },
  failed: false,
  retry: () => undefined,
  load: async () => SCHOOL_FIRST,
  setPhone: async () => SCHOOL_FIRST,
  ask: async () => SCHOOL_FIRST,
};
const CLASSES_FILE = 'classes-template.csv';

/** How the wizard shows a picture just chosen, before it is saved: the file itself on the web. */
const shownPicture = (blob: Blob) => (Platform.OS === 'web' ? { uri: URL.createObjectURL(blob) } : null);

const audienceOf = (tab: string) => (tab === 'Teachers' ? 'teachers' : 'students');

export function LiveOnboarding({ plan }: { plan?: string }) {
  const { wide } = useShell();
  const me = useMe();
  const unread = useUnreadCount();
  const client = useQueryClient();
  const page = useOnboarding();
  const act = useOnboardingActions();
  const data = page.data;
  const school = data?.school?.id ?? null;
  const roster = useRosterActions(school ?? 0);
  const plans = useLearnerPlans(school ?? 0);
  const [pictures, setPictures] = useState<NewPictures>({});

  const person = useMemo(() => {
    if (!me.data) return { name: '', role: '', initial: '', notifications: 0 };
    const shown = adminMe(me.data, school ?? 0, unread.data ?? 0);
    return school === null ? { ...shown, role: 'School Administrator' } : shown;
  }, [me.data, school, unread.data]);

  const design = useMemo(() => (data ? onboardingFromApi(data, API_URL, person) : null), [data, person]);

  const live = useMemo<OnboardingLive | null>(() => {
    if (!data) return null;
    const needSchool = (): number | null => {
      if (school === null) toast(SCHOOL_FIRST);
      return school;
    };
    const said = (r: { ok: boolean; detail: string }) => {
      toast(r.detail);
      return r.ok;
    };
    const finishImport = async (at: number) => {
      const r = await act.finishImport(at);
      if (!r.ok) toast(r.detail);
    };
    return {
      done: stepsDone(data.steps),
      curriculum: data.curriculum ?? null,
      plan: data.plan ?? null,
      save: async (step, state) => {
        if (step === 0) {
          const r = await act.saveProfile(profileBody(state.profile, school, pictures));
          if (r.ok) {
            setPictures({});
            if (school === null) await client.invalidateQueries({ queryKey: ['me'] });
          }
          return said(r);
        }
        const at = needSchool();
        if (at === null) return false;
        if (step === 1) return said(await act.chooseCurriculum(at, state.curriculum));
        if (step === 2) return said(await act.finishImport(at));
        return said(await act.choosePlan(at, state.plan));
      },
      changePicture: async (kind: PictureKind) => {
        if (!pickUpload) {
          toast(NO_PICKER);
          return null;
        }
        const picked = await pickUpload(PICTURES);
        if (!picked) return null;
        const up = await uploadPicture(picked);
        if (!up.id) {
          toast(up.detail ?? 'Could not upload that picture. Please try again.');
          return null;
        }
        setPictures((prev) => ({ ...prev, [kind]: up.id }));
        toast(kind === 'logo' ? 'Logo ready. Save & Continue to keep it.' : 'Banner ready. Save & Continue to keep it.');
        return shownPicture(picked.blob);
      },
      chooseFile: (tab) => {
        const at = needSchool();
        if (at === null) return;
        if (!pickUpload) return toast(NO_PICKER);
        void pickUpload(SHEETS).then(async (file) => {
          if (!file) return;
          if (tab === 'Classes') {
            const r = await act.importClasses(at, file);
            toast(r.detail);
            if (r.ok && (r.created ?? 0) > 0) await finishImport(at);
            return;
          }
          const r = await roster.upload(audienceOf(tab), file);
          toast(r.ok ? `${r.detail} Review it in the Roster Manager.` : r.detail);
          if (!r.ok) return;
          await finishImport(at);
          router.push('/admin/rosters' as Href);
        });
      },
      downloadTemplate: (tab) => {
        if (tab === 'Classes') {
          void saveCsv(CLASSES_FILE, csv([data.class_columns]))
            .then(() => toast(`${CLASSES_FILE} saved.`))
            .catch(() => toast(SAVE_FAILED));
          return;
        }
        const at = needSchool();
        if (at === null) return;
        void api.GET('/api/v1/schools/{school}/roster-imports/', { params: { path: { school: at } } }).then(({ data: rosters }) => {
          const t = rosters?.templates.find((x) => x.audience === audienceOf(tab));
          if (!t) return toast('Couldn’t load the template. Please try again.');
          void saveCsv(t.file, templateCsv(t))
            .then(() => toast(`${t.file} saved.`))
            .catch(() => toast(SAVE_FAILED));
        });
      },
      claimSpaces: () => toast(CLAIM_LATER),
    };
  }, [data, school, act, roster, client, pictures]);

  if (design && live) {
    return wide ? <OnboardingDesk o={design} plans={school === null ? NO_SCHOOL_YET : plans} plan={plan} live={live} /> : <OnboardingPhone o={design} plans={school === null ? NO_SCHOOL_YET : plans} plan={plan} live={live} />;
  }
  const body = page.isError ? (
    <View style={styles.state}>
      <ErrorText message="Could not load your school’s onboarding." />
      <Button label="Try again" icon="sync" variant="secondary" onPress={() => void page.refetch()} />
    </View>
  ) : (
    <Loading label="Loading your school’s onboarding" />
  );
  return wide ? (
    <SchoolDesk search={SEARCH} me={person} help nav={ONBOARDING_NAV} active="Onboarding">
      {body}
    </SchoolDesk>
  ) : (
    <Screen>{body}</Screen>
  );
}

const styles = StyleSheet.create({
  state: { gap: 12, alignItems: 'flex-start', paddingVertical: 24 },
});
