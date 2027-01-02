/** Beside the tabbed card: the year's terms with the fullest streams, and the scale and rubric in use for the level shown. */
import { type ReactNode, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { PageButton } from '@/features/learner/activity/parts';
import { Bar } from '@/features/portal/PortalParts';

import { calendarPanel, capacityBars, gradingPanel, shortTerm, shownYear, type LevelChoice, type Structure } from './structure';
import { BandBadge, Panel } from './StructureParts';
import { undecided, type YearMove } from './year-move';

interface CalendarProps {
  s: Structure;
  today: Date;
  onCloseTerm?: () => void;
  /** The year whose learners are still to move up. */
  moving?: YearMove | null;
  onMoveUp?: () => void;
  /** Promotion's other buttons, for the person whose step each is. */
  children?: ReactNode;
}

export function CalendarCard({ s, today, onCloseTerm, moving, onMoveUp, children }: CalendarProps) {
  const c = useMemo(() => calendarPanel(s, today), [s, today]);
  const seats = useMemo(() => capacityBars(s), [s]);
  const running = s.terms.find((t) => t.status === 'active');
  return (
    <Panel title="Academic Calendar & Term Health">
      <Text style={st.strong}>{c.title}</Text>
      {c.segments.length ? (
        <View style={st.segments}>
          {c.segments.map((g) => (
            <View key={g.label} style={st.segment}>
              <Bar value={1} color={g.state === 'completed' ? Maple.success : Maple.borderStrong} height={8} />
              <Text style={st.small} numberOfLines={1}>
                {g.label}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
      {c.running ? (
        <View style={st.running}>
          <Text style={st.line}>{c.running.label}</Text>
          <Bar value={c.running.progress} color={Maple.blue} height={8} />
        </View>
      ) : (
        <Text style={st.small}>No term is running.</Text>
      )}
      {seats.map((x) => (
        <View key={x.label} style={st.seat}>
          <Text style={st.seatLabel} numberOfLines={1}>
            {x.label}
          </Text>
          <Bar value={x.value} color={Maple.blue} height={8} style={st.seatBar} />
        </View>
      ))}
      {seats.length === 0 ? <Text style={st.small}>Set a stream’s seats to see how full it is.</Text> : null}
      {moving && onMoveUp && undecided(moving) > 0 ? <PageButton label={`Move learners up to ${moving.next_year}`} icon="arrowUp" look="quiet" block onPress={onMoveUp} /> : null}
      {children}
      {running && onCloseTerm ? <PageButton label={`Close ${shortTerm(running.name, shownYear(s)?.name ?? '')}`} icon="lock" look="quiet" block onPress={onCloseTerm} /> : null}
    </Panel>
  );
}

export function GradingCard({ s, level }: { s: Structure; level: LevelChoice }) {
  const g = useMemo(() => gradingPanel(s, level), [s, level]);
  return (
    <Panel title="Grading & Competency Framework">
      <Text style={st.strong}>{g.scale}</Text>
      {g.bands.map((b, i) => (
        <View key={b.label} style={st.bandRow}>
          <BandBadge label={b.label} index={i} />
          <Text style={st.line}>{b.line}</Text>
        </View>
      ))}
      {g.passNote ? <Text style={st.small}>{g.passNote}</Text> : null}
      {g.rubric ? (
        <View style={st.rubric}>
          <Text style={st.rubricText}>
            <Text style={st.rubricName}>{g.rubric.name}</Text>
            {g.rubric.areas ? ` · ${g.rubric.areas}` : ''}
          </Text>
        </View>
      ) : (
        <Text style={st.small}>No competency framework is in use for this level.</Text>
      )}
    </Panel>
  );
}

const st = StyleSheet.create({
  strong: { ...TypeScale.button, fontSize: 15, color: Maple.navy },
  small: { ...TypeScale.meta, color: Maple.secondary },
  line: { ...TypeScale.bodySecondary, color: Maple.body },
  segments: { flexDirection: 'row', gap: Space.xs },
  segment: { flex: 1, minWidth: 0, gap: Space.xxs },
  running: { gap: Space.xs },
  seat: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  seatLabel: { ...TypeScale.bodySecondary, color: Maple.body, width: '38%' },
  seatBar: { flex: 1 },
  bandRow: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  rubric: { padding: Space.sm, borderRadius: Radii.control, backgroundColor: Maple.subtle },
  rubricText: { ...TypeScale.meta, color: Maple.body },
  rubricName: { fontWeight: '700', color: Maple.navy },
});
