/** Close the running term: what stands before it, what closing does, and the close itself, which has no way back. */
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { PageButton } from '@/features/learner/activity/parts';
import { Drawer, Problem } from '@/features/teacher/marking/marking-parts';
import { toast } from '@/lib/toast';

import { afterClosing, closingRows, shortTerm, shownYear, unmarkedNote, type Structure, type StructureLive, type StructureTerm, type TermClosing } from './structure';

const DOT = 22;

interface Props {
  readonly s: Structure;
  readonly term: StructureTerm;
  readonly live: StructureLive;
  readonly onClose: () => void;
}

export function CloseTermBox({ s, term, live, onClose }: Props) {
  const year = shownYear(s)?.name ?? '';
  const name = shortTerm(term.name, year);
  const [closing, setClosing] = useState<TermClosing | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const read = live.closing;
  useEffect(() => {
    let here = true;
    void read(term.id).then((x) => {
      if (!here) return;
      if (typeof x === 'string') setProblem(x);
      else setClosing(x);
    });
    return () => {
      here = false;
    };
  }, [read, term.id]);
  const close = async () => {
    const why = await live.closeTerm(term.id);
    if (why) return setProblem(why);
    toast(closing?.next ? `${name} is closed. ${closing.next.name} is now the current term.` : `${name} is closed.`);
    onClose();
  };
  const unmarked = closing ? unmarkedNote(closing.unmarked) : '';
  return (
    <Drawer visible title={year ? `Close ${name}, ${year}` : `Close ${name}`} onClose={onClose}>
      {closing ? (
        <>
          <View>
            {closingRows(closing).map((r, i) => (
              <View key={r.label} style={[st.row, i > 0 && st.ruled]}>
                <View style={[st.dot, { backgroundColor: r.done ? Maple.successText : Maple.warningText }]} accessible accessibilityLabel={r.done ? 'Done' : 'Not finished'}>
                  {r.done ? <Icon name="tick" size={14} color={Maple.white} /> : <Text style={st.mark}>!</Text>}
                </View>
                <Text style={st.label}>{r.label}</Text>
                <Text style={st.value}>{r.value}</Text>
              </View>
            ))}
          </View>
          <View style={st.note}>
            <Text style={st.text}>{afterClosing(closing)}</Text>
          </View>
          {closing.blocked || unmarked ? (
            <View style={[st.note, st.warning]}>
              <Text style={[st.text, st.warned]}>{closing.blocked || unmarked}</Text>
            </View>
          ) : null}
        </>
      ) : problem ? null : (
        <Text style={st.text}>Reading the term…</Text>
      )}
      <Problem says={problem} />
      <PageButton label={`Close ${name}`} block disabled={!closing || closing.blocked !== ''} onPress={close} />
      <PageButton label="Not yet" look="quiet" block onPress={onClose} />
    </Drawer>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingVertical: Space.sm },
  ruled: { borderTopWidth: 1, borderTopColor: Maple.border },
  dot: { width: DOT, height: DOT, borderRadius: DOT / 2, alignItems: 'center', justifyContent: 'center' },
  mark: { ...TypeScale.meta, fontWeight: '700', color: Maple.white },
  label: { ...TypeScale.bodySecondary, color: Maple.navy, flex: 1, minWidth: 0 },
  value: { ...TypeScale.bodySecondary, color: Maple.navy, fontWeight: '600', flexShrink: 1, textAlign: 'right' },
  note: { padding: Space.sm, borderRadius: Radii.controlLarge, backgroundColor: Maple.blueSoft },
  warning: { backgroundColor: Maple.warningSoft },
  text: { ...TypeScale.bodySecondary, color: Maple.body },
  warned: { color: Maple.warningText },
});
