/** "Moderation": the queue of what was reported or held, the conversation around the open case, and the teacher's decision. */
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { SearchField, Tap } from '@/components/ui';
import { ControlHeight, Maple, Radii, Space } from '@/constants/maple';
import { ui } from '@/features/learner/activity/page-style';
import { WorkPages } from '@/features/learner/squad/WorkPages';
import { Face, LinkButton, PageButton, PageCard, TextBox } from '@/features/learner/activity/parts';
import { SelectBox } from '@/features/teacher/marking/marking-parts';

import { CASE_LABEL, type CaseFilter, type CaseKind, type CaseView, contextOf, DECISIONS, decisionLabel, type ModerationCase, squadNameOf, squadOf, type ThreadMessage } from './squads-page';
import { Badge, CaseTile, FilterButton, FilterChoices, ListRow, MarkOf, Quietly, Tile, useFold } from './squads-parts';
import type { SquadsPageState } from './useSquadsPage';

const KINDS: readonly { readonly key: CaseFilter; readonly label: string }[] = [
  { key: 'all', label: 'Everything' },
  { key: 'report', label: 'Learner reports' },
  { key: 'link', label: 'Links' },
  { key: 'file', label: 'Files' },
];

export const NOTE_MAX = 1000;

/** The chat's state in a pill beside the squad's name. */
const CHAT_SAYS = { open: 'Chat open', paused: 'Chat paused', closed: 'Chat closed' } as const;

export function ModerationQueue({ s }: { s: SquadsPageState }) {
  const [open, turn] = useFold();
  const q = s.cases;
  const count = (view: CaseView) => s.view.cases.filter((c) => (c.decided === null) === (view === 'waiting')).length;
  const views = [
    { key: 'waiting' as const, label: `Needs review (${count('waiting')})` },
    { key: 'resolved' as const, label: `Resolved (${count('resolved')})` },
  ];
  return (
    <PageCard title="Review queue" icon="layers" aside={<FilterButton label="Filter the queue by kind" open={open} narrowed={q.kind !== 'all'} onPress={turn} />}>
      {open ? <FilterChoices label="Show" value={q.kind} options={KINDS} onChange={q.setKind} /> : null}
      <SelectBox label="Cases" value={q.show} options={views} onChange={q.setShow} />
      <SearchField label="Search reports" value={q.words} onChangeText={q.setWords} />
      <View>
        {q.shown.map((c, i) => {
          const squad = squadNameOf(s.view.squads, c);
          return (
            <View key={c.id} style={i > 0 && ui.line}>
              <ListRow says={`${CASE_LABEL[c.kind]}, ${squad}, ${c.about}, ${c.ago}`} on={c.id === q.open?.id} onPress={() => q.pick(c.id)} tile={c.kind === 'report' ? <Tile tone="gold" icon="flag" /> : <CaseTile kind={c.kind} />} aside={<Text style={ui.quiet}>{c.ago}</Text>}>
                <Text style={ui.strong}>{CASE_LABEL[c.kind]}</Text>
                <Text style={ui.text}>{squad}</Text>
                <Text style={ui.quiet}>{c.about}</Text>
              </ListRow>
            </View>
          );
        })}
        {q.shown.length === 0 ? <Text style={[ui.text, styles.none]}>{q.words.trim() || q.kind !== 'all' ? 'No case matches.' : q.show === 'waiting' ? 'Nothing waits for you.' : 'No case has been decided yet.'}</Text> : null}
      </View>
      <View style={[ui.line, styles.foot]}>
        <Quietly icon="lock" says="Only moderators can see reports." />
        {q.show === 'waiting' ? <LinkButton label="View resolved cases" onPress={() => q.setShow('resolved')} /> : <LinkButton label="View cases that wait" onPress={() => q.setShow('waiting')} />}
      </View>
    </PageCard>
  );
}

/** One message; the one the case is about is marked, as reported by a learner or as held by Maple. */
export function ThreadLine({ m, kind }: { m: ThreadMessage; kind: CaseKind }) {
  return (
    <View style={[styles.line, m.reported && styles.reported]}>
      <Face face={m.by.face} name={m.by.name} size={40} />
      <View style={[ui.grow, ui.stackTight]}>
        <View style={ui.between}>
          <View style={ui.wrap}>
            <Text style={ui.strong}>{m.by.name}</Text>
            <Text style={ui.quiet}>{m.time}</Text>
          </View>
          {m.reported ? (
            <View style={styles.flag}>
              <Icon name="flag" size={16} color={Maple.warningText} />
              <Text style={styles.flagText}>{kind === 'report' ? 'Reported message' : 'Held for review'}</Text>
            </View>
          ) : null}
        </View>
        <View style={!m.reported && styles.bubble}>
          <Text style={ui.text}>{m.text}</Text>
        </View>
        {m.pages ? <WorkPages pages={m.pages} by={m.by.name} /> : null}
      </View>
    </View>
  );
}

function Context({ s, item }: { s: SquadsPageState; item: ModerationCase }) {
  const squad = squadOf(s.view.squads, item.squad);
  return (
    <View style={[ui.card, styles.case]}>
      <View style={ui.between}>
        <View style={[ui.row, ui.grow, styles.caseName]}>
          {squad ? <MarkOf mark={squad.mark} /> : null}
          <View style={[ui.grow, ui.stackTight]}>
            <View style={ui.wrap}>
              <Text style={ui.title} accessibilityRole="header">
                {squadNameOf(s.view.squads, item)}
              </Text>
              {squad ? <Badge label={CHAT_SAYS[squad.chat]} /> : null}
            </View>
            <Text style={ui.text}>{`${CASE_LABEL[item.kind]} · ${item.about}`}</Text>
          </View>
        </View>
        <PageButton look="quiet" trailing="external" label="View full thread" onPress={() => s.setDrawer({ kind: 'thread', case: item.id })} />
      </View>
      {item.kind === 'report' ? <Quietly icon="shield" says="Reporter identity protected" /> : null}
      <View style={[ui.line, styles.context]}>
        <Text style={ui.title} accessibilityRole="header">
          Conversation context
        </Text>
        {contextOf(item).map((m) => (
          <ThreadLine key={m.id} m={m} kind={item.kind} />
        ))}
      </View>
    </View>
  );
}

function DecisionCard({ s, item, narrow }: { s: SquadsPageState; item: ModerationCase; narrow: boolean }) {
  const { draft, setDraft } = s.cases;
  if (item.decided) {
    return (
      <PageCard title="Moderation decision" icon="shield">
        <Text style={ui.strong}>{decisionLabel(item.decided.decision, item.kind)}</Text>
        {item.decided.note ? <Text style={ui.text}>{item.decided.note}</Text> : null}
        <Text style={ui.quiet}>{`Decided by ${item.decided.by}`}</Text>
      </PageCard>
    );
  }
  return (
    <PageCard title="Moderation decision" icon="shield">
      <View style={[styles.choices, narrow && styles.choicesNarrow]} accessibilityRole="radiogroup" accessibilityLabel="Moderation decision">
        {DECISIONS.map((d) => {
          const on = draft.decision === d;
          return (
            <Tap key={d} role="radio" checked={on} label={decisionLabel(d, item.kind)} onPress={() => setDraft({ decision: d })} style={[styles.choice, !narrow && ui.grow, on && styles.choiceOn]} hoverStyle={styles.choiceHover}>
              <View style={[styles.radio, on && styles.radioOn]}>{on ? <View style={styles.radioDot} /> : null}</View>
              <Text style={ui.strong}>{decisionLabel(d, item.kind)}</Text>
            </Tap>
          );
        })}
      </View>
      <TextBox label="Private note" tall placeholder="Explain your decision..." value={draft.note} onChangeText={(note) => setDraft({ note })} maxLength={NOTE_MAX} />
      <View style={[ui.between, ui.line, styles.foot]}>
        <View style={styles.stays}>{squadOf(s.view.squads, item.squad)?.chat === 'paused' ? <Quietly icon="lock" says="Chat stays paused until you reopen it." /> : null}</View>
        <PageButton forward label="Review decision" disabled={draft.decision === null} onPress={() => s.setDrawer({ kind: 'decide', case: item.id })} />
      </View>
    </PageCard>
  );
}

export function ModerationCaseView({ s, narrow }: { s: SquadsPageState; narrow: boolean }) {
  const item = s.cases.open;
  if (!item) {
    return (
      <PageCard>
        <Text style={ui.text}>Choose a case to see the conversation around it.</Text>
      </PageCard>
    );
  }
  return (
    <>
      <Context s={s} item={item} />
      <DecisionCard s={s} item={item} narrow={narrow} />
    </>
  );
}

const styles = StyleSheet.create({
  none: { paddingVertical: Space.lg, textAlign: 'center' },
  foot: { paddingTop: Space.sm, gap: Space.xs },
  case: { gap: Space.sm },
  caseName: { minWidth: 220 },
  context: { paddingTop: Space.md, gap: Space.xs },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.sm, padding: Space.sm, borderRadius: Radii.control },
  bubble: { paddingHorizontal: Space.sm, paddingVertical: Space.xs, borderRadius: Radii.controlLarge, backgroundColor: Maple.blueSoft },
  reported: { backgroundColor: Maple.goldTint },
  flag: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs },
  flagText: { ...ui.quiet, fontWeight: '600', color: Maple.warningText },
  choices: { flexDirection: 'row', gap: Space.sm },
  choicesNarrow: { flexDirection: 'column' },
  choice: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: ControlHeight.large, paddingHorizontal: Space.md, borderRadius: Radii.controlLarge, borderWidth: 1, borderColor: Maple.borderStrong, backgroundColor: Maple.surface },
  choiceOn: { borderColor: Maple.navy, backgroundColor: Maple.blueSelected },
  choiceHover: { backgroundColor: Maple.blueSoft },
  radio: { width: 20, height: 20, borderRadius: Radii.pill, borderWidth: 1, borderColor: Maple.borderStrong, alignItems: 'center', justifyContent: 'center', backgroundColor: Maple.surface },
  radioOn: { borderColor: Maple.navy },
  radioDot: { width: 10, height: 10, borderRadius: Radii.pill, backgroundColor: Maple.navy },
  stays: { flex: 1, minWidth: 220 },
});
