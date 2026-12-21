/**
 * National exam registration in the real app: the approved design (ExamHomeViews) drawn with the learner's own
 * application and saved schools from the Go API, its controls opening the next pages of the journey.
 */
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useMemo } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { ErrorText, useShell } from '@/components/ui';
import { L } from '@/features/learner/frame/LightFrame';
import { api, API_URL } from '@/lib/api/client';

import { adaptExamHome, type ExamHomeApi, type ExamHomeData, type ExamHomeSchool } from './examHome';
import { type ExamHomeLive, ExamHomeDesk, ExamHomePhone } from './ExamHomeViews';

export const examHomeKey = ['national-exams', 'home'] as const;

/** The learner's registration page: sittings, their application and saved schools. */
export function useExamHome() {
  return useQuery({
    queryKey: examHomeKey,
    queryFn: async (): Promise<ExamHomeApi> => {
      const { data, error } = await api.GET('/api/v1/national-exams/home/');
      if (error || !data) throw new Error(error?.detail ?? 'Could not load your exam registration.');
      return data;
    },
  });
}

/** A saved school beside the others she saved, itself first; the page takes four at most. */
const compareWith = (school: ExamHomeSchool, saved: readonly ExamHomeSchool[]) => [school, ...saved.filter((x) => x.id !== school.id)].map((x) => x.id).join(',');

const actions = (page: ExamHomeData): ExamHomeLive => ({
  onBrowse: ({ exam, year }) => router.push({ pathname: '/learn/exams/centres', params: { exam, year: String(year) } }),
  onContinue: (application) => router.push({ pathname: '/learn/exams/apply', params: { id: String(application) } }),
  onCompare: (school) => router.push({ pathname: '/learn/exams/compare', params: { ids: compareWith(school, page.saved) } }),
});

export function LiveExamHome() {
  const { wide } = useShell();
  const home = useExamHome();
  const page = useMemo(() => (home.data ? adaptExamHome(home.data, API_URL) : undefined), [home.data]);
  if (!page) {
    return (
      <View style={s.center}>
        {home.isPending ? <ActivityIndicator color={L.blue} size="large" accessibilityLabel="Loading your exam registration" /> : <ErrorText message={home.error?.message ?? 'Could not load your exam registration.'} />}
      </View>
    );
  }
  const live = actions(page);
  return wide ? <ExamHomeDesk page={page} live={live} /> : <ExamHomePhone page={page} live={live} />;
}

const s = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: L.canvas },
});
