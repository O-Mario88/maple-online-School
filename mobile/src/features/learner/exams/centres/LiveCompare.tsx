/**
 * Compare Schools in the real app: the approved design (CompareViews) on what each school records of itself and its
 * places, venues and verified results for the sitting, both from the Go API. Selecting a centre starts the learner's
 * one application for the sitting.
 */
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { Button, useShell } from '@/components/ui';
import { Space, TypeScale } from '@/constants/maple';
import { L } from '@/features/learner/frame/LightFrame';
import { api, API_URL } from '@/lib/api/client';

import { openStep, Waiting } from '../apply/applicationData';
import { compareProblem } from './centres';
import { adaptCompare } from './compare';
import { CompareDesk, type CompareLive, ComparePhone } from './CompareViews';
import { type Sitting, useCentres, useSitting, useStart, why } from './LiveCentres';

const discover = (sitting: Sitting) => router.push({ pathname: '/learn/exams/centres', params: { exam: sitting.exam, year: String(sitting.year) } });

function useSchools(ids: readonly number[]) {
  return useQuery({
    queryKey: ['network', 'compare', ids],
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/network/compare/', { params: { query: { ids: ids.join(',') } } });
      if (error || !data) throw new Error(why(error, 'Could not compare these schools.'));
      return data;
    },
  });
}

/** Fewer than two schools: what to do about it, and the page to do it on. */
function TooFew({ sitting, chosen }: { sitting: Sitting; chosen: number }) {
  return (
    <View style={s.few}>
      <Text style={s.fewText}>{compareProblem(chosen)}</Text>
      <Button label="Find exam centres" icon="search" onPress={() => discover(sitting)} />
    </View>
  );
}

function LoadedCompare({ sitting, ids }: { sitting: Sitting; ids: readonly number[] }) {
  const { wide } = useShell();
  const schools = useSchools(ids);
  const centres = useCentres(sitting.exam, sitting.year, '');
  const start = useStart(sitting);
  if (!schools.data || !centres.data) return <Waiting label="Loading the comparison" error={schools.error?.message ?? centres.error?.message} />;
  const page = adaptCompare({ choice: sitting, near: schools.data.near, schools: schools.data.results, centres: centres.data.results, application: centres.data.application }, API_URL);
  const live: CompareLive = {
    selecting: start.isPending ? start.variables : undefined,
    error: start.error?.message,
    onHome: () => router.push('/learn'),
    onDiscover: () => discover(sitting),
    onSchool: (school) => router.push({ pathname: '/learn/exams/schools/[slug]', params: { slug: school.slug } }),
    onSelect: (school) => start.mutate(school.id, { onSuccess: (id) => openStep(id, 'centre') }),
    onApplication: (id) => router.push({ pathname: '/learn/applications', params: { application: String(id) } }),
  };
  return wide ? <CompareDesk page={page} live={live} /> : <ComparePhone page={page} live={live} />;
}

export function LiveCompare({ exam, year, ids }: { exam?: string; year?: number; ids: readonly number[] }) {
  const { sitting, waiting } = useSitting(exam, year);
  if (!sitting) return waiting;
  return compareProblem(ids.length) ? <TooFew sitting={sitting} chosen={ids.length} /> : <LoadedCompare sitting={sitting} ids={ids} />;
}

const s = StyleSheet.create({
  few: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Space.md, padding: Space.lg, backgroundColor: L.canvas },
  fewText: { ...TypeScale.body, color: L.navy, textAlign: 'center' },
});
