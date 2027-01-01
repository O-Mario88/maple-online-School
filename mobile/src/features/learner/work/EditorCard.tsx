/** "My work": the typed solution, code, files, scanned pages and viva, one tab each. */
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Modal } from '@/components/ui/Modal';
import { PageEdges } from '@/components/ui/PageEdges';
import { WindowArea } from '@/components/ui/WindowArea';
import { useOpenTabInView } from '@/components/ui/open-tab-in-view';
import { Maple, Space, TypeScale } from '@/constants/maple';
import type { IconName } from '@/lib/icons';

import { SolutionEditor } from './editor/SolutionEditor';
import { CodePane } from './panes/CodePane';
import { FilesPane } from './panes/FilesPane';
import { ScannerPane } from './panes/ScannerPane';
import { VivaPane } from './panes/VivaPane';
import type { Workspace } from './useWorkspace';
import { card } from './work-style';
import { WorkButton } from './WorkButton';
import { savedText, takesCode, takesViva, type WorkPage, type WorkTab } from './workspace';

const TABS: readonly { key: WorkTab; label: string; icon: IconName }[] = [
  { key: 'text', label: 'Text editor', icon: 'doc' },
  { key: 'code', label: 'Code', icon: 'code' },
  { key: 'files', label: 'Files', icon: 'folder' },
  { key: 'scanner', label: 'Scanner', icon: 'scanFrame' },
  { key: 'viva', label: 'Viva', icon: 'mic' },
];
/** The ways this work can be answered. */
const tabsOf = (work: WorkPage) => TABS.filter((t) => (t.key === 'code' ? takesCode(work) : t.key === 'viva' ? takesViva(work) : true));
const GRAPH_NAME = 'the graph';

function Saved({ s }: { s: Workspace }) {
  if (!s.work.editable) return <Text style={card.quiet}>Handed in</Text>;
  if (s.saving === 'problem') return <WorkButton label="Not saved. Try again" icon="sync" look="small" onPress={() => void s.retry()} />;
  if (s.saving !== 'saved') return <Text style={card.quiet}>Saving…</Text>;
  return (
    <View style={styles.saved} accessibilityLiveRegion="polite">
      <Icon name="tick" size={15} color={Maple.success} />
      <Text style={styles.savedText}>{savedText(s.work.saved_at)}</Text>
    </View>
  );
}

function TextPane({ s }: { s: Workspace }) {
  const [full, setFull] = useState(false);
  const { work, typed } = s;
  const page = { solution: typed.solution, finalAnswer: typed.final_answer, picture: work.graph, pictureName: GRAPH_NAME, editable: work.editable, onChange: s.write };
  return (
    <>
      {/* The page reads the work when it opens, so it opens afresh after full screen. */}
      {full ? null : <SolutionEditor key={s.joins} {...page} full={false} onFull={() => setFull(true)} />}
      <Modal visible={full} animationType="fade" onRequestClose={() => setFull(false)}>
        <WindowArea>
          <PageEdges style={styles.full} edges={['top', 'right', 'bottom', 'left']}>
            {full ? <SolutionEditor key={s.joins} {...page} full onFull={() => setFull(false)} /> : null}
          </PageEdges>
        </WindowArea>
      </Modal>
    </>
  );
}

const PANES: Readonly<Record<WorkTab, (props: { s: Workspace }) => React.ReactNode>> = { text: TextPane, code: CodePane, files: FilesPane, scanner: ScannerPane, viva: VivaPane };

export function EditorCard({ s, tab, onTab, phone }: { s: Workspace; tab: WorkTab; onTab: (tab: WorkTab) => void; phone: boolean }) {
  const Pane = PANES[tab];
  const [strip, placed] = useOpenTabInView(tab);
  return (
    <View style={[card.card, styles.card]}>
      <View style={styles.head}>
        <Text style={card.title} accessibilityRole="header">
          My work
        </Text>
        <Saved s={s} />
      </View>
      <ScrollView ref={strip} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs} accessibilityRole="tablist">
        {tabsOf(s.work).map((t, i) => {
          const on = t.key === tab;
          return (
            <View key={t.key} style={styles.holder} onLayout={placed(t.key)}>
              {i > 0 ? <View style={styles.rule} /> : null}
              <Pressable style={[styles.tab, phone && styles.tabPhone, on && styles.tabOn]} onPress={() => onTab(t.key)} accessibilityRole="tab" accessibilityState={{ selected: on }}>
                <Icon name={t.icon} size={18} color={Maple.navy} />
                <Text style={[styles.tabText, on && styles.tabTextOn]}>{t.label}</Text>
              </Pressable>
            </View>
          );
        })}
      </ScrollView>
      <Pane s={s} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: 0, paddingTop: Space.xs },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 32 },
  saved: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs },
  savedText: { ...TypeScale.meta, color: Maple.body },
  tabs: { flexGrow: 1, borderBottomWidth: 1, borderBottomColor: Maple.border, marginBottom: Space.xs },
  holder: { flexGrow: 1, flexDirection: 'row', alignItems: 'center' },
  rule: { width: 1, height: 22, backgroundColor: Maple.border },
  tab: { flexGrow: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Space.xs, minHeight: 42, paddingHorizontal: Space.xs, borderBottomWidth: 3, borderBottomColor: Maple.surface },
  tabPhone: { minHeight: 46 },
  tabOn: { borderBottomColor: Maple.blue, backgroundColor: Maple.subtle },
  tabText: { ...TypeScale.label, color: Maple.navy },
  tabTextOn: { fontWeight: '700' },
  full: { flex: 1, backgroundColor: Maple.surface },
});
