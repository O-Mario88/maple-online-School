/** The learner whose work is open: who they are and where the work stands, the way to the next learner, and the work in four tabs. */
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Tap } from '@/components/ui';
import { useOpenTabInView } from '@/components/ui/open-tab-in-view';
import { ControlHeight, Maple, Radii, Space, TabIndicator, TypeScale } from '@/constants/maple';
import { ui } from '@/features/learner/activity/page-style';
import { Face } from '@/features/learner/activity/parts';
import { openWorkFile } from '@/features/files/open-file';
import { shortDayMonth } from '@/lib/format/dates';
import { toast } from '@/lib/toast';

import { type LearnerWork, statusOf } from './marking-page';
import { DataTable, Inner, Pill } from './marking-parts';
import { SubmissionTab } from './SubmissionTab';
import { type MarkingPageState, WORK_TABS, type WorkTab } from './useMarkingPage';

function Step({ icon, label, to, s }: { icon: 'chevronLeft' | 'chevronRight'; label: string; to: string | null; s: MarkingPageState }) {
  const off = to === null;
  return (
    <Tap onPress={() => to !== null && s.actions.open(to)} disabled={off} label={label} style={[styles.step, off && styles.stepOff]} hoverStyle={styles.stepHover}>
      <Icon name={icon} size={18} color={off ? Maple.disabledText : Maple.navy} />
    </Tap>
  );
}

function Who({ work, s, phone }: { work: LearnerWork; s: MarkingPageState; phone: boolean }) {
  const status = statusOf(work.row.status);
  const facts = work.submission ? [`Attempt ${work.submission.attempt}`, work.row.submitted ? `Submitted ${shortDayMonth(work.row.submitted)}` : ''] : ['Nothing handed in'];
  return (
    <View style={styles.who}>
      <Face face={work.row.face} name={work.row.name} size={phone ? 52 : 72} />
      <View style={[ui.grow, ui.stackTight]}>
        <View style={[ui.wrap, styles.name]}>
          <Text style={styles.nameText} accessibilityRole="header">
            {work.row.name}
          </Text>
          <Pill label={status.label} tone={status.tone} />
        </View>
        <Text style={ui.text}>{facts.filter(Boolean).join('  ·  ')}</Text>
      </View>
      <View style={ui.row}>
        <Step icon="chevronLeft" label="Previous learner" to={s.before} s={s} />
        <Step icon="chevronRight" label="Next learner" to={s.after} s={s} />
      </View>
    </View>
  );
}

function TabRow({ tab, onTab }: { tab: WorkTab; onTab: (tab: WorkTab) => void }) {
  const [strip, placed] = useOpenTabInView(tab);
  return (
    <ScrollView ref={strip} horizontal showsHorizontalScrollIndicator={false} style={styles.tabs} contentContainerStyle={styles.tabRow} accessibilityRole="tablist" accessibilityLabel="Parts of this submission">
      {WORK_TABS.map((t) => {
        const on = t.key === tab;
        return (
          <Tap key={t.key} role="tab" selected={on} onPress={() => onTab(t.key)} onLayout={placed(t.key)} label={t.label} style={styles.tab}>
            <Text style={[styles.tabText, on && styles.tabTextOn]}>{t.label}</Text>
            {on ? <View style={styles.tabUnder} /> : null}
          </Tap>
        );
      })}
    </ScrollView>
  );
}

function PartTwo({ work }: { work: LearnerWork }) {
  const part = work.submission?.partTwo;
  if (!part) return <Empty>This work has no second part.</Empty>;
  return (
    <Inner>
      <Text style={ui.strong}>What changed</Text>
      <Text style={[ui.text, styles.ink]}>{part.change}</Text>
      {part.answers.map((a) => (
        <View key={a.prompt} style={[ui.stackTight, ui.line, styles.padTop]}>
          <Text style={ui.strong}>{a.prompt}</Text>
          <Text style={[ui.text, styles.ink]}>{a.answer || 'Nothing written.'}</Text>
        </View>
      ))}
    </Inner>
  );
}

function Evidence({ work, title }: { work: LearnerWork; title: string }) {
  const files = work.submission?.evidence ?? [];
  const among = files.filter((f) => f.path).map((f) => ({ path: f.path, name: f.title }));
  const open = (path: string, name: string) => openWorkFile({ path, name }, { among, about: `${work.row.name} · ${title}` }).catch(() => toast(`Could not open ${name}. Please try again.`));
  return (
    <View style={ui.stack}>
      <Inner>
        <Text style={ui.strong}>Handed in with the work</Text>
        {files.length === 0 ? <Text style={ui.text}>No file was handed in.</Text> : null}
        {files.map((f) => {
          const row = (
            <>
              <Icon name={f.kind === 'image' ? 'image' : 'doc'} size={22} color={Maple.blue} />
              <View style={ui.grow}>
                <Text style={ui.strong}>{f.title}</Text>
                <Text style={ui.quiet}>{f.meta}</Text>
              </View>
            </>
          );
          if (!f.path) {
            return (
              <View key={f.id} style={[ui.row, styles.file]}>
                {row}
              </View>
            );
          }
          return (
            <Tap key={f.id} onPress={() => void open(f.path, f.title)} label={`Open ${f.title}, ${f.meta}`} style={[ui.row, styles.file]}>
              {row}
            </Tap>
          );
        })}
      </Inner>
      {work.competencies.length > 0 ? (
        <View style={ui.stack}>
          <Text style={ui.strong}>Curriculum competency achievement</Text>
          <DataTable says="Each learning outcome and the level assessed" columns={['Learning outcome', 'Assessment level']} rows={work.competencies.map((c) => [c.outcome, c.level])} flex={[3, 2]} />
        </View>
      ) : null}
      {work.skills.length > 0 ? (
        <View style={ui.stack}>
          <Text style={ui.strong}>Generic skills evidence</Text>
          <DataTable says="Each generic skill and what showed it" columns={['Generic skill', 'Evidence']} rows={work.skills.map((k) => [k.skill, k.evidence])} flex={[2, 3]} />
        </View>
      ) : null}
    </View>
  );
}

function History({ work }: { work: LearnerWork }) {
  if (work.history.length === 0) return <Empty>Nothing has happened to this work yet.</Empty>;
  return <DataTable says="What has happened to this work, oldest first" columns={['Date', 'Event', 'Performed by']} rows={work.history.map((h) => [shortDayMonth(h.date), h.event, h.by])} flex={[3, 5, 4]} boldFirst={false} />;
}

function Empty({ children }: { children: string }) {
  return (
    <Inner>
      <Text style={[ui.text, styles.empty]}>{children}</Text>
    </Inner>
  );
}

export function SubmissionCard({ s, work, phone }: { s: MarkingPageState; work: LearnerWork; phone: boolean }) {
  const first = work.row.name.split(' ')[0];
  return (
    <View style={ui.card}>
      <Who work={work} s={s} phone={phone} />
      {work.submission ? (
        <>
          <TabRow tab={s.tab} onTab={s.setTab} />
          {s.tab === 'submission' ? <SubmissionTab s={s} work={work.submission} stacked={phone} /> : null}
          {s.tab === 'part2' ? <PartTwo work={work} /> : null}
          {s.tab === 'evidence' ? <Evidence work={work} title={s.view.title} /> : null}
          {s.tab === 'history' ? <History work={work} /> : null}
        </>
      ) : (
        <Empty>{`${first} has not handed in this work.`}</Empty>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  who: { flexDirection: 'row', alignItems: 'center', gap: Space.md },
  name: { columnGap: Space.sm },
  nameText: { ...TypeScale.sectionTitle, color: Maple.navy },
  step: { width: ControlHeight.standard, height: ControlHeight.standard, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.borderStrong, backgroundColor: Maple.surface },
  stepOff: { borderColor: Maple.disabledBorder, backgroundColor: Maple.disabledSurface },
  stepHover: { backgroundColor: Maple.blueSoft },
  tabs: { flexGrow: 0, borderBottomWidth: 1, borderBottomColor: Maple.borderStrong },
  tabRow: { gap: Space.xl, paddingHorizontal: Space.xs },
  tab: { flexDirection: 'row', alignItems: 'center', minHeight: ControlHeight.touch, paddingHorizontal: Space.xs },
  tabText: { ...TypeScale.body, fontWeight: '500', color: Maple.secondary },
  tabTextOn: { fontWeight: '700', color: Maple.navy },
  tabUnder: { position: 'absolute', left: 0, right: 0, bottom: 0, height: TabIndicator.thickness, borderTopLeftRadius: Radii.control, borderTopRightRadius: Radii.control, backgroundColor: Maple.navy },
  ink: { color: Maple.navy },
  padTop: { paddingTop: Space.sm },
  file: { minHeight: ControlHeight.touch },
  empty: { paddingVertical: Space.xl, textAlign: 'center' },
});
