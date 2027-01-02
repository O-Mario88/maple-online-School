import { Fragment, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useWindowDimensions } from '@/lib/window-size';

import { Button, ErrorText, Loading, useShell } from '@/components/ui';
import { useCurrentChild } from '@/features/portal/PortalFrame';
import { CANVAS } from '@/features/portal/tokens';
import { ChildPromotionCard } from '@/features/promotion/ChildPromotionCard';
import { API_URL } from '@/lib/api/client';
import { toast } from '@/lib/toast';

import { downloadReportCardFile, useParentAcademics } from './academics-api';
import { adaptParentAcademics, type ParentAcademicsLive } from './academics-data';
import { AcademicsDesk, AcademicsPhone, AcademicsTablet } from './AcademicsViews';
import { HelpCard } from './HelpCard';
import { type OpenedWork, WorkSheet } from './WorkSheet';

const DESK_FROM = 1280;

export function LiveParentAcademics() {
  const { wide } = useShell();
  const { width } = useWindowDimensions();
  const [childId] = useCurrentChild();
  const [term, setTerm] = useState<string | undefined>(undefined);
  const [opened, setOpened] = useState<OpenedWork | null>(null);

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
    onDownloadReportCard: (file, title) => {
      void downloadReportCardFile(file, title)
        .then(() => toast(`Downloaded ${title}.`))
        .catch((e: Error) => toast(e.message));
    },
    onOpenHomework: (item) => setOpened({ kind: 'homework', item }),
    onOpenGrade: (item) => setOpened({ kind: 'grade', item }),
    help: child?.student_user_id ? (
      <Fragment key={child.student_user_id}>
        <HelpCard child={{ learnerId: child.student_user_id, name: child.name }} />
        <ChildPromotionCard child={{ learnerId: child.student_user_id, name: child.name }} />
      </Fragment>
    ) : undefined,
    skillTree: child?.student_user_id ? { learnerId: child.student_user_id, name: child.name } : undefined,
  };

  const Page = !wide ? AcademicsPhone : width >= DESK_FROM ? AcademicsDesk : AcademicsTablet;
  return (
    <>
      <Page p={viewData} live={live} />
      <WorkSheet opened={opened} onClose={() => setOpened(null)} />
    </>
  );
}

const styles = StyleSheet.create({
  stateWrap: { flex: 1, backgroundColor: CANVAS, padding: 32, alignItems: 'center', justifyContent: 'center', gap: 14 },
});
