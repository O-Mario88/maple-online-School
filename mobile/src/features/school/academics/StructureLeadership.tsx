/**
 * Academic Structure › the leadership parts under the structure (Edwin's design notes of 23 Dec 2026, H to K):
 * curriculum delivery by class and by subject, the Academic Intelligence Centre, the co-curricular programme and
 * guidance and counselling. Each part draws the API's answer; one the person may not read is left out.
 */
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button, ErrorText } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { Segments } from '@/features/school/kit/AdminKit';
import { FormLabel } from '@/features/shared/DesignForm';
import { FormSheet } from '@/features/shared/FormSheet';
import { DELIVERY_NOTE, deliveryClassRows, deliveryLines, deliverySubjectRows, type SchoolDelivery } from '@/lib/curriculum/delivery';
import { type CoProgramme, programmeRows } from '@/lib/school/cocurricular';
import { type CounselSummary, counsellorRows } from '@/lib/school/counselling';

import {
  classDeliveryLine,
  COUNSELLING_NOTE,
  counsellingLines,
  failedLine,
  type Intelligence,
  INTELLIGENCE_COLUMNS,
  intelligenceKpis,
  intelligenceNote,
  intelligenceRows,
  type Leadership,
  type LeadershipActions,
  PROGRAMME_NOTE,
  programmeLine,
} from './leadership';
import { Grid, type GridColumn, Panel } from './StructureParts';

const BY_CLASS = 'By class';
const BY_SUBJECT = 'By subject';
const WIDE_TABLE = 1080;
/** A long delivery table opens on its first rows, so the parts under it stay in reach. */
const ROWS_SHOWN = 8;
const COUNSELLING_PATH = '/admin/counselling';

const cols = (titles: readonly (readonly [string, number])[]): GridColumn[] => titles.map(([title, flex]) => ({ title, flex }));
const CLASS_COLUMNS = cols([['#', 0.4], ['Class', 1.5], ['Class Teacher', 1.5], ['Taught', 0.9], ['Resourced', 1], ['Scheme', 1.2], ['Outcomes', 1], ['Assessed', 0.9], ['Handed In', 1], ['Outstanding', 1.1], ['To Support', 1]]);
const SUBJECT_COLUMNS = cols([['#', 0.4], ['Subject', 1.7], ['Classes', 0.8], ['Taught', 0.9], ['Resourced', 1], ['Schemes', 1.2], ['Outcomes', 1], ['Assessed', 0.9], ['AoI', 0.7], ['Projects', 0.8], ['Practicals', 1], ['To Support', 1]]);
const CENTRE_COLUMNS = cols(INTELLIGENCE_COLUMNS.map((title, i) => [title, i === 4 ? 1.6 : i < 2 ? 1.3 : 1] as const));
const PROGRAMME_COLUMNS = cols([['#', 0.4], ['Activity', 1.8], ['Kind', 1.6], ['Classes', 1.1], ['Meets', 1.6], ['Patrons', 1.5], ['Members', 1.2]]);
const COUNSELLOR_COLUMNS = cols([['#', 0.4], ['Counsellor', 2], ['Counsels as', 1.8], ['Follow-ups due', 1.2]]);

function Delivery({ d, onClass }: { d: SchoolDelivery; onClass: (id: number) => void }) {
  const [view, setView] = useState(BY_CLASS);
  const [all, setAll] = useState(false);
  const byClass = view === BY_CLASS;
  const every = byClass
    ? deliveryClassRows(d).map((cells, i) => ({ key: String(d.classes[i].class.id), cells, hint: `Open ${d.classes[i].class.name}’s curriculum delivery`, onPress: () => onClass(d.classes[i].class.id) }))
    : deliverySubjectRows(d).map((cells, i) => ({ key: String(d.subjects[i].subject.id), cells }));
  const rows = all ? every : every.slice(0, ROWS_SHOWN);
  const kind = byClass ? 'classes' : 'subjects';
  return (
    <Panel title="Curriculum Delivery" right={<Segments items={[BY_CLASS, BY_SUBJECT]} active={view} onChange={setView} size={13} />}>
      <Text style={st.note}>
        {byClass
          ? 'Topics taught and resourced, the term’s scheme of work, outcomes assessed and work handed in. Open a class for its topics and next steps.'
          : 'Each subject across the classes that take it: Activities of Integration, projects and practicals handed in, each apart.'}
      </Text>
      <Grid columns={byClass ? CLASS_COLUMNS : SUBJECT_COLUMNS} rows={rows} empty="No class has a curriculum to deliver yet." minWidth={WIDE_TABLE} />
      {every.length > ROWS_SHOWN ? (
        <View style={st.more}>
          <Text style={st.small}>{`Showing ${rows.length} of ${every.length} ${kind}`}</Text>
          <Button label={all ? 'Show fewer' : `Show all ${every.length} ${kind}`} variant="secondary" onPress={() => setAll((was) => !was)} />
        </View>
      ) : null}
    </Panel>
  );
}

function Centre({ i }: { i: Intelligence }) {
  const kpis = intelligenceKpis(i);
  return (
    <Panel title="Academic Intelligence Centre">
      {kpis.length ? (
        <View style={st.kpis}>
          {kpis.map((k) => (
            <View key={k.label} style={st.kpi} accessible accessibilityLabel={`${k.label}: ${k.value}. ${k.note}`}>
              <Text style={st.kpiLabel}>{k.label}</Text>
              <Text style={st.kpiValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
                {k.value}
              </Text>
              <Text style={st.small}>{k.note}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {i.analytics_pending ? null : (
        <Grid columns={CENTRE_COLUMNS} rows={intelligenceRows(i).map((cells) => ({ key: `${cells[0]}-${cells[1]}`, cells }))} empty="No learner is in a subject class yet." />
      )}
      <Text style={st.note}>{intelligenceNote(i)}</Text>
    </Panel>
  );
}

function Programme({ p, onManage }: { p: CoProgramme; onManage: () => void }) {
  return (
    <Panel title="Co-curricular Programme" right={<Button label="Manage Programme" icon="settings" variant="secondary" onPress={onManage} />}>
      <Text style={st.note}>{PROGRAMME_NOTE}</Text>
      <Grid columns={PROGRAMME_COLUMNS} rows={programmeRows(p).map((cells, i) => ({ key: String(p.activities[i].id), cells }))} empty="No activities yet." />
      <Text style={st.body}>{programmeLine(p)}</Text>
    </Panel>
  );
}

function Counselling({ c, onOpen, onManage }: { c: CounselSummary; onOpen: () => void; onManage: () => void }) {
  const controls = (
    <View style={st.controls}>
      <Button label="Who Counsels" icon="people" variant="secondary" onPress={onManage} />
      <Button label="Open Counselling" icon="heart" variant="secondary" onPress={onOpen} />
    </View>
  );
  return (
    <Panel title="Guidance & Counselling" right={controls}>
      <Text style={st.note}>{COUNSELLING_NOTE}</Text>
      {counsellingLines(c).map((line) => (
        <Text key={line} style={st.body}>
          {line}
        </Text>
      ))}
      <Grid columns={COUNSELLOR_COLUMNS} rows={counsellorRows(c).map((cells, i) => ({ key: String(c.counsellors[i].id), cells }))} empty="Nobody counsels at the school yet." minWidth={420} />
    </Panel>
  );
}

/** The read-only sheets a build without its own opens: a class's delivery and the programme, from the page's data. */
export function ClassSheet({ d, id, onClose }: { d: SchoolDelivery; id: number; onClose: () => void }) {
  const row = d.classes.find((c) => c.class.id === id);
  return (
    <FormSheet visible={id > 0} title={row ? `${row.class.name} · Curriculum Delivery` : 'Curriculum Delivery'} onClose={onClose}>
      <Text style={st.note}>{DELIVERY_NOTE}</Text>
      {row ? (
        <>
          <Text style={st.body}>{classDeliveryLine(row)}</Text>
          <FormLabel>This term</FormLabel>
          {deliveryLines(row).map((l) => (
            <View key={l.label} style={st.line}>
              <Text style={st.lineLabel}>{l.label}</Text>
              <Text style={[st.body, st.lineValue]}>{l.value}</Text>
            </View>
          ))}
        </>
      ) : null}
    </FormSheet>
  );
}

function ProgrammeOverview({ p, visible, onClose }: { p: CoProgramme; visible: boolean; onClose: () => void }) {
  return (
    <FormSheet visible={visible} title="Co-curricular Programme" onClose={onClose}>
      <Text style={st.body}>{programmeLine(p)}</Text>
      <FormLabel>Activities</FormLabel>
      {p.activities.length === 0 ? <Text style={st.body}>No activities yet.</Text> : null}
      {programmeRows(p).map((cells, i) => (
        <View key={p.activities[i].id} style={st.item}>
          <Text style={st.lineLabel}>{cells[1]}</Text>
          <Text style={st.body}>{[cells[2], cells[3], cells[4], cells[5]].filter(Boolean).join(' · ')}</Text>
        </View>
      ))}
      <FormLabel>An activity can be</FormLabel>
      <Text style={st.body}>{p.kinds.map((k) => k.label).join(', ')}</Text>
    </FormSheet>
  );
}

function CounsellorsSheet({ c, visible, onClose }: { c: CounselSummary; visible: boolean; onClose: () => void }) {
  return (
    <FormSheet visible={visible} title="Guidance & Counselling" onClose={onClose}>
      <Text style={st.note}>{COUNSELLING_NOTE}</Text>
      <FormLabel>Who counsels</FormLabel>
      {c.counsellors.length === 0 ? <Text style={st.body}>Nobody counsels at the school yet.</Text> : null}
      {counsellorRows(c).map((cells, i) => (
        <View key={c.counsellors[i].id} style={st.line}>
          <Text style={st.lineLabel}>{cells[1]}</Text>
          <Text style={[st.body, st.lineValue]}>{cells[2]}</Text>
        </View>
      ))}
    </FormSheet>
  );
}

export function StructureLeadership({ data, actions = {}, wide }: { data: Leadership; actions?: LeadershipActions; wide: boolean }) {
  const router = useRouter();
  const [classId, setClassId] = useState(0);
  const [programme, setProgramme] = useState(false);
  const [counsellors, setCounsellors] = useState(false);
  const { delivery, intelligence, programme: p, counselling, failed = [] } = data;
  if (!delivery && !intelligence && !p && !counselling && failed.length === 0) return null;
  return (
    <View style={st.parts}>
      {failed.length ? (
        <View style={st.failed}>
          <ErrorText message={failedLine(failed)} />
          {actions.retry ? <Button label="Try again" icon="sync" variant="secondary" onPress={actions.retry} /> : null}
        </View>
      ) : null}
      {delivery ? <Delivery d={delivery} onClass={actions.openClass ?? setClassId} /> : null}
      {intelligence ? <Centre i={intelligence} /> : null}
      {p || counselling ? (
        <View style={wide ? st.pair : st.parts}>
          {p ? (
            <View style={wide ? st.half : undefined}>
              <Programme p={p} onManage={actions.manageProgramme ?? (() => setProgramme(true))} />
            </View>
          ) : null}
          {counselling ? (
            <View style={wide ? st.half : undefined}>
              <Counselling c={counselling} onOpen={() => router.push(COUNSELLING_PATH)} onManage={actions.manageCounsellors ?? (() => setCounsellors(true))} />
            </View>
          ) : null}
        </View>
      ) : null}
      {delivery ? <ClassSheet d={delivery} id={classId} onClose={() => setClassId(0)} /> : null}
      {p ? <ProgrammeOverview p={p} visible={programme} onClose={() => setProgramme(false)} /> : null}
      {counselling ? <CounsellorsSheet c={counselling} visible={counsellors} onClose={() => setCounsellors(false)} /> : null}
    </View>
  );
}

const st = StyleSheet.create({
  parts: { gap: Space.md },
  failed: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Space.sm },
  more: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: Space.sm },
  controls: { flexShrink: 1, flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  pair: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.md },
  half: { flex: 1, minWidth: 0 },
  note: { ...TypeScale.bodySecondary, color: Maple.secondary },
  body: { ...TypeScale.bodySecondary, color: Maple.body },
  small: { ...TypeScale.meta, color: Maple.secondary },
  kpis: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.md },
  kpi: { flexGrow: 1, flexBasis: 130, minWidth: 0, padding: Space.sm, gap: Space.xxs, borderRadius: Radii.card, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  kpiLabel: { ...TypeScale.label, fontSize: 13, color: Maple.body },
  kpiValue: { ...TypeScale.kpi, color: Maple.navy },
  line: { flexDirection: 'row', gap: Space.sm, paddingVertical: Space.xs, borderBottomWidth: 1, borderBottomColor: Maple.border },
  lineLabel: { ...TypeScale.label, color: Maple.navy, flex: 1 },
  lineValue: { flex: 1.4 },
  item: { gap: Space.xxs, paddingVertical: Space.xs, borderBottomWidth: 1, borderBottomColor: Maple.border },
});
