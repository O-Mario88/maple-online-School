import { type ComponentType, createContext, useContext, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, ErrorText, Loading, useShell } from '@/components/ui';
import { CANVAS } from '@/features/portal/tokens';
import { API_URL } from '@/lib/api/client';

import {
  adaptWorkspaceAdmin,
  postSchoolAction,
  putSchoolWorkspaceSection,
  resolveWorkspaceAssets,
  type SchoolWorkspaceModule,
  useSchoolWorkspace,
} from './workspace-api';

export interface SchoolWorkspaceLiveContextValue {
  module: SchoolWorkspaceModule;
  saveSection: (section: Record<string, unknown>) => Promise<void>;
  runAction: (path: string, payload: Record<string, unknown>) => Promise<void>;
}

const SchoolWorkspaceLiveContext = createContext<SchoolWorkspaceLiveContextValue | null>(null);

/** Returns live Go API persistence helpers when inside `LiveAdminWorkspace` / `LiveOnboardingWorkspace`, or `null` in mock design builds. */
export function useSchoolWorkspaceLive(): SchoolWorkspaceLiveContextValue | null {
  return useContext(SchoolWorkspaceLiveContext);
}

interface LiveWorkspaceProps<T> {
  module: SchoolWorkspaceModule;
  propKey: string;
  desk: ComponentType<{ a: T }>;
  phone: ComponentType<{ a: T }>;
  loadingLabel: string;
}

/**
 * Renders an approved School Admin design view (`Desk` / `Phone`) fed directly by
 * `/api/v1/institutions/workspace/{module}/` from the Go API + PostgreSQL.
 */
export function LiveAdminWorkspace<T>({ module, propKey, desk: Desk, phone: Phone, loadingLabel }: LiveWorkspaceProps<T>) {
  const { wide } = useShell();
  const query = useSchoolWorkspace(module);
  const adapted = useMemo(() => (query.data ? adaptWorkspaceAdmin<T>(query.data, propKey, API_URL) : null), [query.data, propKey]);
  const liveCtx = useMemo<SchoolWorkspaceLiveContextValue>(
    () => ({
      module,
      saveSection: async (section) => {
        await putSchoolWorkspaceSection(module, section);
        void query.refetch();
      },
      runAction: async (path, payload) => {
        await postSchoolAction(path, payload);
        void query.refetch();
      },
    }),
    [module, query],
  );

  if (query.isPending && !adapted) {
    return (
      <View style={styles.stateWrap}>
        <Loading label={loadingLabel} />
      </View>
    );
  }
  if (query.isError || !adapted) {
    return (
      <View style={styles.stateWrap}>
        <ErrorText message={query.error?.message ?? `Could not load ${loadingLabel.toLowerCase()}.`} />
        <Button label="Try again" onPress={() => void query.refetch()} />
      </View>
    );
  }
  return <SchoolWorkspaceLiveContext.Provider value={liveCtx}>{wide ? <Desk a={adapted} /> : <Phone a={adapted} />}</SchoolWorkspaceLiveContext.Provider>;
}

interface LiveOnboardingProps<T> {
  desk: ComponentType<{ o: T; plan?: string }>;
  phone: ComponentType<{ o: T; plan?: string }>;
  plan?: string;
}

/** Renders the approved 4-step School Onboarding Wizard backed by `/api/v1/institutions/workspace/onboarding/`. */
export function LiveOnboardingWorkspace<T>({ desk: Desk, phone: Phone, plan }: LiveOnboardingProps<T>) {
  const { wide } = useShell();
  const query = useSchoolWorkspace('onboarding');
  const adapted = useMemo(() => (query.data ? (resolveWorkspaceAssets(query.data.section, API_URL) as T) : null), [query.data]);
  const liveCtx = useMemo<SchoolWorkspaceLiveContextValue>(
    () => ({
      module: 'onboarding',
      saveSection: async (section) => {
        await putSchoolWorkspaceSection('onboarding', section);
        void query.refetch();
      },
      runAction: async (path, payload) => {
        await postSchoolAction(path, payload);
        void query.refetch();
      },
    }),
    [query],
  );

  if (query.isPending && !adapted) {
    return (
      <View style={styles.stateWrap}>
        <Loading label="Loading school onboarding wizard" />
      </View>
    );
  }
  if (query.isError || !adapted) {
    return (
      <View style={styles.stateWrap}>
        <ErrorText message={query.error?.message ?? 'Could not load onboarding wizard.'} />
        <Button label="Try again" onPress={() => void query.refetch()} />
      </View>
    );
  }
  return <SchoolWorkspaceLiveContext.Provider value={liveCtx}>{wide ? <Desk o={adapted} plan={plan} /> : <Phone o={adapted} plan={plan} />}</SchoolWorkspaceLiveContext.Provider>;
}

const styles = StyleSheet.create({
  stateWrap: { flex: 1, backgroundColor: CANVAS, padding: 32, alignItems: 'center', justifyContent: 'center', gap: 14 },
});
