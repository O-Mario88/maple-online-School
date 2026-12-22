/**
 * The School Network pages on the API: the listed schools with the learner's own saves and
 * applications, and the calls the designed pages make. Shared by /learn/schools and /learn/apply.
 */
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { ErrorText } from '@/components/ui';
import { L } from '@/features/learner/frame/LightFrame';
import type { ApplyActions } from '@/features/learner/schools/useApply';
import type { NetActions } from '@/features/learner/schools/useSchoolNetwork';
import { pickFiles, postFile } from '@/features/learner/exams/apply/documentFiles';
import { API_URL } from '@/lib/api/client';
import { todayISO } from '@/lib/today';

import {
  useNetworkApplications,
  useNetworkPlans,
  useNetworkPrefs,
  useNetworkSaves,
  useNetworkSchools,
  useSaveDraft,
  useSetPrefs,
  useSetSaved,
  useStartApplication,
  useSubmitApplication,
  useViewSchool,
} from './queries';
import { attachDocument, networkData, prefsBody, toApplicationBody } from './school-network';

const HERO = require('@/assets/images/school-network-hero.png') as number;

export function useLiveNetwork() {
  const schools = useNetworkSchools();
  const saves = useNetworkSaves();
  const applications = useNetworkApplications();
  const prefs = useNetworkPrefs();
  const plans = useNetworkPlans();
  const save = useSetSaved();
  const choose = useSetPrefs();
  const start = useStartApplication();
  const submit = useSubmitApplication();
  const view = useViewSchool();
  const draft = useSaveDraft();

  const queries = [schools, saves, applications, prefs, plans];
  const setSaved = async (id: string, on: boolean) => {
    await save.mutateAsync({ id: Number(id), on });
  };
  const network: NetActions = {
    setSaved,
    viewed: (id) => view.mutate(Number(id)),
    savePrefs: async (p) => {
      await choose.mutateAsync(prefsBody(p));
    },
  };
  const apply: ApplyActions = {
    setSaved,
    start: async (id) => {
      await start.mutateAsync(Number(id));
    },
    // Starting again returns the same application, so this finds its id before sending.
    submit: async (id, form) => {
      const app = await start.mutateAsync(Number(id));
      await submit.mutateAsync({ id: app.id, body: toApplicationBody(form) });
    },
    // Starting again returns the same application, so this finds its id before keeping the draft.
    saveDraft: async (id, form, step) => {
      const app = await start.mutateAsync(Number(id));
      await draft.mutateAsync({ id: app.id, body: { step, form: { ...form } } });
    },
    attachFile: (schoolId, docKey) =>
      attachDocument(
        {
          pick: async () => (await pickFiles(false))[0] ?? null,
          start: (id) => start.mutateAsync(id),
          send: async (app, key, file) => (await postFile(`/api/v1/network/applications/${app}/documents/`, { doc_key: key }, file)) as { file: string },
        },
        schoolId,
        docKey,
      ),
  };
  const net =
    schools.data && saves.data && applications.data && prefs.data && plans.data
      ? networkData({ schools: schools.data, saved: saves.data, applications: applications.data, prefs: prefs.data, plans: plans.data, today: todayISO(), apiBase: API_URL, hero: HERO })
      : undefined;
  return { pending: queries.some((q) => q.isPending), error: queries.find((q) => q.error)?.error, net, network, apply };
}

/** While the School Network loads, or if it can't. */
export function NetworkStatus({ pending, error }: { pending: boolean; error?: Error | null }) {
  if (pending) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={L.blue} size="large" accessibilityLabel="Loading the School Network" />
      </View>
    );
  }
  return (
    <View style={styles.center}>
      <ErrorText message={error?.message ?? 'Could not load the School Network.'} />
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 16, backgroundColor: L.canvas },
});
