/** "Planned sessions" on the Live sessions tab (Edwin approved it on 30 December 2026): each question, and what can be done with it. */
import { StyleSheet, Text, View } from 'react-native';

import { Maple, Space, TypeScale } from '@/constants/maple';
import { ui } from '@/features/learner/activity/page-style';
import { PageButton } from '@/features/learner/activity/parts';

import { type SessionRow, sessionRows } from './squad-sessions';
import { squadOf } from './squads-page';
import type { SquadsPageState } from './useSquadsPage';

function Actions({ s, row }: { s: SquadsPageState; row: SessionRow }) {
  const { id, question } = row.session;
  if (row.begun) return <PageButton look="quiet" label="Close with a summary" says={`Close with a summary: ${question}`} onPress={() => s.setDrawer({ kind: 'closeSession', session: id })} />;
  return (
    <View style={styles.buttons}>
      <PageButton look="quiet" label="Move" says={`Move: ${question}`} onPress={() => s.setDrawer({ kind: 'moveSession', session: id })} />
      <PageButton look="quiet" label="Cancel" says={`Cancel: ${question}`} onPress={() => s.setDrawer({ kind: 'cancelSession', session: id })} />
    </View>
  );
}

function Row({ s, row, phone }: { s: SquadsPageState; row: SessionRow; phone: boolean }) {
  const squad = squadOf(s.view.squads, row.session.squad)?.name ?? '';
  if (phone) {
    return (
      <View style={[ui.line, styles.rowPhone]}>
        <Text style={ui.strong}>{row.session.question}</Text>
        <Text style={ui.quiet}>{`${squad} · ${row.when} · ${row.how}`}</Text>
        <View style={styles.start}>
          <Actions s={s} row={row} />
        </View>
      </View>
    );
  }
  return (
    <View style={[ui.line, styles.row]}>
      <Text style={[ui.strong, styles.colQuestion]}>{row.session.question}</Text>
      <Text style={[ui.text, styles.colSquad]}>{squad}</Text>
      <Text style={[ui.text, styles.colWhen]}>{row.when}</Text>
      <Text style={[ui.text, styles.colHow]}>{row.how}</Text>
      <View style={styles.colAction}>
        <Actions s={s} row={row} />
      </View>
    </View>
  );
}

export function PlannedSessions({ s, phone }: { s: SquadsPageState; phone: boolean }) {
  const rows = sessionRows(s.view.sessions, s.view.now ?? new Date());
  return (
    <View style={ui.card}>
      <View style={ui.between}>
        <View style={[ui.grow, ui.stackTight, styles.title]}>
          <Text style={ui.title} accessibilityRole="header">
            Planned sessions
          </Text>
          <Text style={ui.quiet}>Each one has a question the squad answers together</Text>
        </View>
        <PageButton icon="plus" label="Plan a session" disabled={s.view.squads.length === 0} onPress={() => s.setDrawer({ kind: 'planSession', plan: null })} />
      </View>
      {rows.length === 0 ? (
        <Text style={ui.text}>{s.view.squads.length === 0 ? 'Create a squad first. Then you can plan a session for it here.' : 'No session is planned.'}</Text>
      ) : (
        <View>
          {phone ? null : (
            <View style={styles.head}>
              <Text style={[styles.headText, styles.colQuestion]}>Question</Text>
              <Text style={[styles.headText, styles.colSquad]}>Squad</Text>
              <Text style={[styles.headText, styles.colWhen]}>When</Text>
              <Text style={[styles.headText, styles.colHow]}>How</Text>
              <View style={styles.colAction} />
            </View>
          )}
          {rows.map((row) => (
            <Row key={row.session.id} s={s} row={row} phone={phone} />
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  title: { minWidth: 220 },
  head: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingHorizontal: Space.sm, paddingVertical: Space.sm, backgroundColor: Maple.blueSelected },
  headText: { ...TypeScale.label, fontWeight: '600', color: Maple.navy },
  row: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingHorizontal: Space.sm, paddingVertical: Space.sm },
  rowPhone: { gap: Space.xs, paddingVertical: Space.sm },
  start: { flexDirection: 'row' },
  colQuestion: { flex: 2.6 },
  colSquad: { flex: 1 },
  colWhen: { flex: 1 },
  colHow: { flex: 0.6 },
  colAction: { width: 210, alignItems: 'flex-end' },
  buttons: { flexDirection: 'row', gap: Space.xs },
});
