import { useMemo, useState } from 'react';
import { router } from 'expo-router';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { Button, ErrorText, Loading, useShell } from '@/components/ui';
import { viewedProgressHref } from '@/features/learner/progress/ViewedProgressScreen';
import { useCurrentChild } from '@/features/portal/PortalFrame';
import { CANVAS } from '@/features/portal/tokens';
import { API_URL } from '@/lib/api/client';
import { toast } from '@/lib/toast';

import { downloadReportCardFile, useParentAcademics } from './academics-api';
import { adaptParentAcademics, type ParentAcademicsLive } from './academics-data';
import { AcademicsDesk, AcademicsPhone, AcademicsTablet } from './AcademicsViews';

const DESK_FROM = 1280;

export function LiveParentAcademics() {
  const { wide } = useShell();
  const { width } = useWindowDimensions();
  const [childId] = useCurrentChild();
  const [term, setTerm] = useState<string | undefined>(undefined);

  const query = useParentAcademics(childId, term);
  const viewData = useMemo(() => (query.data ? adaptParentAcademics(query.data, API_URL) : null), [query.data]);

  if (query.isPending && !viewData) {
    return (
      <View style={styles.stateWrap}>
        <Loading label="Loading academic records" />
      </View>
    );
  }

  if (query.isError || !query.data || !viewData) {
    return (
      <View style={styles.stateWrap}>
        <ErrorText message={query.error?.message ?? 'Could not load academic records.'} />
        <Button label="Try again" onPress={() => void query.refetch()} />
      </View>
    );
  }

  const child = query.data.children.find((c) => c.id === query.data.selected_child_id) ?? query.data.children[0];
  const live: ParentAcademicsLive = {
    availableTerms: query.data.available_terms,
    onSelectTerm: (next) => setTerm(next),
    onDownloadReportCard: (reportId, title) => {
      if (!reportId) {
        toast(`${title} is not published yet.`);
        return;
      }
      void downloadReportCardFile(reportId, title)
        .then(() => toast(`Downloaded ${title}.`))
        .catch((e: Error) => toast(e.message));
    },
    onSkillTree: child
      ? () => router.push(viewedProgressHref('parent', child.id, child.name))
      : undefined,
  };

  if (!wide) return <AcademicsPhone p={viewData} live={live} />;
  return width >= DESK_FROM ? <AcademicsDesk p={viewData} live={live} /> : <AcademicsTablet p={viewData} live={live} />;
}

const styles = StyleSheet.create({
  stateWrap: { flex: 1, backgroundColor: CANVAS, padding: 32, alignItems: 'center', justifyContent: 'center', gap: 14 },
});
