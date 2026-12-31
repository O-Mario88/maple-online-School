import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';

import { Button, EmptyState, ErrorText, Loading, Screen } from '@/components/ui';
import { useCurrentChild } from '@/features/portal/PortalFrame';
import { api } from '@/lib/api/client';

import { type ApiWeek, weekView } from './week-data';
import { WeekPage } from './WeekPage';

/** The chosen child's week from the Go API. The address names an earlier week (?week=2026-12-21), so it can be opened again. */
export function LiveWeek() {
  const { week } = useLocalSearchParams<{ week?: string }>();
  const [child] = useCurrentChild();
  const query = useQuery({
    queryKey: ['family', 'week', child, week ?? ''],
    queryFn: async (): Promise<ApiWeek> => {
      const { data, error } = await api.GET('/api/v1/family/week/', { params: { query: { child_id: child || undefined, week } } });
      if (!data) throw new Error((error as { detail?: string } | undefined)?.detail ?? 'The week could not be loaded. Please try again.');
      return data;
    },
  });
  if (query.data && query.data.children.length > 0) {
    return <WeekPage view={weekView(query.data)} onOpenWeek={(from) => router.setParams({ week: from })} />;
  }
  return (
    <Screen title="This week at school" width="wide">
      {query.isPending ? <Loading label="Loading the week" /> : null}
      {query.isError ? (
        <>
          <ErrorText message={query.error.message} />
          <Button label="Try again" onPress={() => void query.refetch()} />
        </>
      ) : null}
      {query.data ? <EmptyState icon="people" title="No linked children yet" body="Once a child is linked and approved on your family account, their week appears here." /> : null}
    </Screen>
  );
}
