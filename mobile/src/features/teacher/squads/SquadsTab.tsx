/** "My squads": the class's squads with their members and chat, the next discussion, what needs review and the squad still to set up. */
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { SearchField, Tap } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { ui } from '@/features/learner/activity/page-style';
import { FaceStack, PageButton, PageCard } from '@/features/learner/activity/parts';

import { FromClassCard } from './FromClass';
import { CASE_LABEL, type ChatFilter, type ModerationCase, type Squad, setupSummary, squadNameOf, squadOf, toSetUp, waiting } from './squads-page';
import { CaseTile, ChatDot, Count, FilterButton, FilterChoices, ListRow, MarkOf, StepMark, useFold } from './squads-parts';
import type { SquadsPageState } from './useSquadsPage';

const CHATS: readonly { readonly key: ChatFilter; readonly label: string }[] = [
  { key: 'all', label: 'All squads' },
  { key: 'open', label: 'Chat open' },
  { key: 'paused', label: 'Chat paused' },
  { key: 'closed', label: 'Chat closed' },
];

/** Faces drawn on a row; the rest are a number. */
const FACES = 3;
const FACE = 28;

function Members({ squad }: { squad: Squad }) {
  const more = squad.members.length - FACES;
  const shown = squad.members.slice(0, FACES);
  return (
    <View style={styles.members} accessible accessibilityLabel={`${squad.members.length} members`}>
      <FaceStack faces={shown.map((m) => m.face)} names={shown.map((m) => m.name)} size={FACE} />
      {more > 0 ? (
        <View style={styles.more}>
          <Text style={styles.moreText}>{`+${more}`}</Text>
        </View>
      ) : null}
      <Text style={ui.strong}>{String(squad.members.length)}</Text>
    </View>
  );
}

function SquadRow({ s, squad, phone }: { s: SquadsPageState; squad: Squad; phone: boolean }) {
  const closed = squad.chat === 'closed';
  const button = (
    <PageButton
      look="quiet"
      label={closed ? 'Review setup' : 'Manage'}
      says={closed ? `Review setup of ${squad.name}` : `Manage ${squad.name}`}
      onPress={() => (closed ? s.setDrawer({ kind: 'setup', squad: squad.id }) : s.openSquad(squad.id))}
    />
  );
  const name = (
    <View style={[ui.row, styles.name]}>
      <MarkOf mark={squad.mark} />
      <View style={[ui.grow, ui.stackTight]}>
        <Text style={ui.strong}>{squad.name}</Text>
        <Text style={ui.quiet}>{squad.topic}</Text>
      </View>
    </View>
  );
  if (phone) {
    return (
      <View style={[ui.line, styles.rowPhone]}>
        <View style={ui.row}>
          <View style={ui.grow}>{name}</View>
          <ChatDot chat={squad.chat} />
        </View>
        <View style={ui.between}>
          <Members squad={squad} />
          {button}
        </View>
      </View>
    );
  }
  return (
    <View style={[ui.line, styles.row]}>
      <View style={styles.colName}>{name}</View>
      <View style={styles.colMembers}>
        <Members squad={squad} />
      </View>
      <View style={styles.colChat}>
        <ChatDot chat={squad.chat} />
      </View>
      <View style={styles.colAction}>{button}</View>
    </View>
  );
}

function ClassSquads({ s, phone }: { s: SquadsPageState; phone: boolean }) {
  const [open, turn] = useFold();
  const { words, setWords, chat, setChat, shown } = s.squads;
  return (
    <PageCard title="Class squads" icon="people">
      <View style={ui.row}>
        <View style={ui.grow}>
          <SearchField label="Search squads" value={words} onChangeText={setWords} />
        </View>
        <FilterButton label="Filter squads by chat" open={open} narrowed={chat !== 'all'} onPress={turn} />
      </View>
      {open ? <FilterChoices label="Show" value={chat} options={CHATS} onChange={setChat} /> : null}
      <View>
        {phone ? null : (
          <View style={styles.head}>
            <Text style={[styles.headText, styles.colName]}>Squad</Text>
            <Text style={[styles.headText, styles.colMembers]}>Members</Text>
            <Text style={[styles.headText, styles.colChat]}>Chat</Text>
            <Text style={[styles.headText, styles.colAction]}>Action</Text>
          </View>
        )}
        {shown.map((squad) => (
          <SquadRow key={squad.id} s={s} squad={squad} phone={phone} />
        ))}
        {shown.length === 0 ? <Text style={[ui.text, styles.none]}>{s.view.squads.length === 0 ? 'This class has no squads yet.' : 'No squad matches.'}</Text> : null}
      </View>
    </PageCard>
  );
}

function Upcoming({ s }: { s: SquadsPageState }) {
  const next = s.view.upcoming;
  if (!next) return null;
  const start = async () => {
    await s.actions.startSession();
    s.setTab('live');
  };
  return (
    <PageCard title="Upcoming discussion" icon="video">
      <View style={ui.between}>
        <View style={[ui.row, ui.grow, styles.upcoming]}>
          <View style={[ui.grow, ui.stackTight]}>
            <Text style={ui.strong}>{next.title}</Text>
            <Text style={ui.quiet}>{`${squadOf(s.view.squads, next.squad)?.name ?? ''} · ${next.when}`}</Text>
          </View>
        </View>
        {next.call ? <PageButton look="quiet" icon="playLine" label="Start session" onPress={start} /> : null}
      </View>
    </PageCard>
  );
}

function ReviewRow({ s, item }: { s: SquadsPageState; item: ModerationCase }) {
  const squad = squadNameOf(s.view.squads, item);
  return (
    <ListRow hint="Opens it to review" on={false} onPress={() => s.openCase(item.id)} tile={<CaseTile kind={item.kind} />} aside={<Icon name="chevronRight" size={18} color={Maple.secondary} />}>
      <Text style={ui.strong}>{CASE_LABEL[item.kind]}</Text>
      <Text style={ui.quiet}>{`${squad} · ${item.ago}`}</Text>
    </ListRow>
  );
}

/** Rows on the dashboard's review card; the queue has the rest. */
const REVIEWS = 3;

export function SquadsMain({ s, phone }: { s: SquadsPageState; phone: boolean }) {
  return (
    <>
      <FromClassCard s={s} />
      <ClassSquads s={s} phone={phone} />
      <Upcoming s={s} />
    </>
  );
}

export function SquadsSide({ s }: { s: SquadsPageState }) {
  const cases = waiting(s.view.cases);
  const squad = toSetUp(s.view.squads);
  return (
    <>
      <PageCard title="Needs review" icon="shield" beside={cases.length > 0 ? <Count n={cases.length} /> : undefined}>
        <View>
          {cases.slice(0, REVIEWS).map((c, i) => (
            <View key={c.id} style={i > 0 && ui.line}>
              <ReviewRow s={s} item={c} />
            </View>
          ))}
          {cases.length === 0 ? <Text style={ui.text}>Nothing waits for you.</Text> : null}
        </View>
        <PageButton block label="Open moderation queue" onPress={() => s.setTab('moderation')} />
      </PageCard>
      {squad ? (
        <View style={styles.setup}>
          <View style={styles.setupHead}>
            <Icon name="settings" size={22} color={Maple.navy} />
            <View style={[ui.grow, ui.stackTight]}>
              <Text style={ui.title} accessibilityRole="header">
                Before opening chat
              </Text>
              <Text style={ui.text}>{squad.name}</Text>
            </View>
          </View>
          <View style={styles.setupBody}>
            <View>
              {setupSummary(squad).map((step, i) => (
                <View key={step.key} style={[ui.row, styles.step, i > 0 && ui.line]} accessible accessibilityLabel={`${step.label}: ${step.done ? 'done' : 'to do'}`}>
                  <StepMark done={step.done} />
                  <Text style={[ui.text, ui.grow]}>{step.label}</Text>
                </View>
              ))}
            </View>
            <Tap onPress={() => s.setDrawer({ kind: 'setup', squad: squad.id })} label={`Finish setup of ${squad.name}`} style={styles.finish} hoverStyle={styles.finishHover}>
              <Text style={styles.finishText}>Finish setup</Text>
            </Tap>
          </View>
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 40, paddingHorizontal: Space.sm, borderRadius: Radii.control, backgroundColor: Maple.blueSelected },
  headText: { ...TypeScale.label, fontWeight: '600', color: Maple.navy },
  row: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 72, paddingHorizontal: Space.sm, paddingVertical: Space.xs },
  rowPhone: { gap: Space.sm, paddingVertical: Space.sm },
  name: { minWidth: 0 },
  colName: { flex: 9, minWidth: 0 },
  colMembers: { flex: 6, minWidth: 0 },
  colChat: { flex: 4, minWidth: 0 },
  colAction: { width: 140, alignItems: 'stretch' },
  members: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  more: { height: 28, minWidth: 28, paddingHorizontal: Space.xxs, borderRadius: Radii.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: Maple.blueSelected },
  moreText: { ...TypeScale.meta, fontWeight: '600', color: Maple.navy },
  none: { paddingVertical: Space.lg, textAlign: 'center' },
  upcoming: { minWidth: 220 },
  setup: { borderRadius: Radii.card, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface, overflow: 'hidden' },
  setupHead: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, padding: Space.md, backgroundColor: Maple.blueSelected },
  step: { minHeight: 44 },
  setupBody: { padding: Space.md, gap: Space.sm },
  finish: { minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.controlLarge, borderWidth: 1, borderColor: Maple.blue, backgroundColor: Maple.surface },
  finishHover: { backgroundColor: Maple.blueSoft },
  finishText: { ...TypeScale.button, color: Maple.navy },
});
