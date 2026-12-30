/** The Academic Structure card's other tabs: the overview, campuses and calendar, grade streams, scales and rubrics. */
import { type ReactNode, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { Bar } from '@/features/portal/PortalParts';
import { MiniBtn } from '@/features/school/kit/AdminKit';

import { BOARDING, FRAMEWORK_USES, labelOf, type LevelChoice, longDate, orderedFrameworks, overview, SCALE_KINDS, SCHOOL_TYPES, shortDates, sourceLabel, type Structure, termProgress, type Unit } from './structure';
import { BandBadge, Grid, LevelChips, StatePill } from './StructureParts';

interface TabProps {
  s: Structure;
  /** Opens a unit's form: 0 adds one. */
  onOpen: (unit: Unit, id: number) => void;
}

function Section({ title, note, add, onAdd, children }: { title: string; note?: string; add?: string; onAdd?: () => void; children: ReactNode }) {
  return (
    <View style={st.section}>
      <View style={st.sectionHead}>
        <View style={st.flex}>
          <Text style={st.sectionTitle} accessibilityRole="header">
            {title}
          </Text>
          {note ? <Text style={st.note}>{note}</Text> : null}
        </View>
        {add && onAdd ? <MiniBtn label={add} icon="plus" onPress={onAdd} /> : null}
      </View>
      {children}
    </View>
  );
}

export function OverviewTab({ s }: { s: Structure }) {
  const rows = useMemo(() => overview(s), [s]);
  return (
    <View style={st.tab}>
      <Text style={st.note}>{`${s.school.name} follows ${s.school.authority}. Each level below is set up on the other tabs.`}</Text>
      <Grid
        columns={[{ title: 'Level', flex: 1.1 }, { title: 'Classes', flex: 1 }, { title: 'Streams', width: 88 }, { title: 'Learners / Seats', flex: 1.1 }, { title: 'Subjects', width: 92 }, { title: 'Grading Scale', flex: 1.8 }, { title: 'Rubric', flex: 1.5 }]}
        empty="This school has no class levels yet."
        minWidth={760}
        rows={rows.map((r) => ({ key: String(r.id), cells: [r.level, r.classes, r.streams, r.seats === '—' ? String(r.learners) : r.seats, r.subjects, r.scale, r.rubric] }))}
      />
    </View>
  );
}

const YEAR_TONES = { current: 'green', upcoming: 'blue', closed: 'grey' } as const;
const TERM_TONES = { active: 'green', upcoming: 'blue', completed: 'grey' } as const;
const titled = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

export function CalendarTab({ s, onOpen, today }: TabProps & { today: Date }) {
  const year = s.years.find((y) => y.id === s.year)?.name ?? '';
  return (
    <View style={st.tab}>
      <Section title="Campuses" add="Add Campus" onAdd={() => onOpen('campus', 0)}>
        <Grid
          columns={[{ title: 'Campus', flex: 1.6 }, { title: 'District', flex: 1 }, { title: 'School Type', flex: 1.4 }, { title: 'Enrolled', width: 96 }, { title: 'Status', width: 110 }]}
          empty="No campus yet. Add the school’s main campus."
          rows={s.campuses.map((c) => ({
            key: String(c.id),
            hint: `${c.name}. Open to change it`,
            onPress: () => onOpen('campus', c.id),
            cells: [c.is_main ? `${c.name} · Main` : c.name, c.district || '—', `${labelOf(SCHOOL_TYPES, c.school_type)} · ${labelOf(BOARDING, c.boarding)}`, c.enrolled, <StatePill key="s" label={c.is_active ? 'Active' : 'Inactive'} tone={c.is_active ? 'green' : 'grey'} />],
          }))}
        />
      </Section>
      <Section title="Academic Years" add="New Academic Year" onAdd={() => onOpen('year', 0)}>
        <Grid
          columns={[{ title: 'Year', flex: 1 }, { title: 'First Day', flex: 1.2 }, { title: 'Last Day', flex: 1.2 }, { title: 'Terms', width: 80 }, { title: 'Status', width: 110 }]}
          empty="No academic year yet."
          rows={s.years.map((y) => ({
            key: String(y.id),
            hint: `Academic year ${y.name}. Open to change it`,
            onPress: () => onOpen('year', y.id),
            cells: [y.name, longDate(y.start_date), longDate(y.end_date), y.terms, <StatePill key="s" label={titled(y.status)} tone={YEAR_TONES[y.status]} />],
          }))}
        />
      </Section>
      <Section title={year ? `Terms / Semesters of ${year}` : 'Terms / Semesters'} add="Create Term" onAdd={() => onOpen('term', 0)}>
        <Grid
          columns={[{ title: 'Term', flex: 1.2 }, { title: 'Dates', flex: 1.3 }, { title: 'Holiday Breaks', flex: 1.8 }, { title: 'Progress', flex: 1.1 }, { title: 'Status', width: 110 }]}
          empty="This year has no terms yet."
          rows={s.terms.map((t) => {
            const done = termProgress(t.start_date, t.end_date, today);
            return {
              key: String(t.id),
              hint: `${t.name}. Open to change it`,
              onPress: () => onOpen('term', t.id),
              cells: [
                t.name,
                shortDates(t.start_date, t.end_date),
                t.breaks.length ? t.breaks.map((b) => `${b.name} (${shortDates(b.start_date, b.end_date)})`).join(', ') : '—',
                <View key="p" style={st.progress}>
                  <Bar value={done / 100} color={t.status === 'completed' ? Maple.success : Maple.blue} height={6} style={st.progressBar} />
                  <Text style={st.small}>{`${done}%`}</Text>
                </View>,
                <StatePill key="s" label={titled(t.status)} tone={TERM_TONES[t.status]} />,
              ],
            };
          })}
        />
      </Section>
    </View>
  );
}

export function StreamsTab({ s, onOpen, onSubjectClass, phone }: TabProps & { onSubjectClass: (id: number) => void; phone?: boolean }) {
  const [level, setLevel] = useState<LevelChoice>('all');
  const rows = s.streams.filter((x) => level === 'all' || x.level_id === level);
  const taught = s.subject_classes.filter((x) => level === 'all' || x.level_id === level);
  return (
    <View style={st.tab}>
      <View style={[st.bar, phone && st.barPhone]}>
        <LevelChips levels={s.levels} value={level} onChange={setLevel} />
        <MiniBtn label="Add Stream" icon="plus" onPress={() => onOpen('stream', 0)} />
      </View>
      <Grid
        columns={[{ title: 'Stream', flex: 1.3 }, { title: 'Class', width: 72 }, { title: 'Class Teacher', flex: 1.5 }, { title: 'Seats', flex: 1.3 }, { title: 'Campus', flex: 1.2 }, { title: 'Pathway', flex: 1 }, { title: 'Status', width: 104 }]}
        empty="No grade streams here yet."
        minWidth={820}
        rows={rows.map((x) => ({
          key: String(x.id),
          hint: `${x.name}. Open to change it`,
          onPress: () => onOpen('stream', x.id),
          cells: [
            x.name,
            x.class_level,
            x.teacher || 'Not assigned',
            x.capacity ? (
              <View key="c" style={st.progress}>
                <Bar value={x.enrolled / x.capacity} color={Maple.blue} height={6} style={st.progressBar} />
                <Text style={st.small}>{`${x.enrolled}/${x.capacity}`}</Text>
              </View>
            ) : (
              `${x.enrolled} enrolled`
            ),
            x.campus || '—',
            x.pathway || '—',
            <StatePill key="s" label={x.is_active ? 'Active' : 'Inactive'} tone={x.is_active ? 'green' : 'grey'} />,
          ],
        }))}
      />
      <Section title="Subject Classes" note="Who teaches each subject to each stream" add="Add Subject Class" onAdd={() => onSubjectClass(0)}>
        <Grid
          columns={[{ title: 'Subject class', flex: 1.8 }, { title: 'Stream', flex: 1 }, { title: 'Teacher', flex: 1.7 }, { title: 'Curriculum', flex: 1.5 }, { title: 'Learners', flex: 1 }]}
          empty="No subject classes here yet."
          rows={taught.map((x) => ({
            key: String(x.id),
            hint: `${x.name}. Open to change its teacher`,
            onPress: () => onSubjectClass(x.id),
            cells: [x.name, x.stream || '—', x.teacher || 'Not assigned', x.curriculum, x.learners],
          }))}
        />
      </Section>
    </View>
  );
}

export function ScalesTab({ s, onOpen }: TabProps) {
  return (
    <View style={st.tab}>
      <View style={st.bar}>
        <Text style={[st.note, st.flex]}>{`A scale’s pass mark is the ordinary pass on report cards. Maple’s mastery threshold stays at ${s.mastery_threshold}% and is never the pass mark.`}</Text>
        <MiniBtn label="Add Scale" icon="plus" onPress={() => onOpen('scale', 0)} />
      </View>
      {s.scales.length === 0 ? <Text style={st.note}>No grading scale yet. Report cards use Maple’s default bands until the school adds one.</Text> : null}
      {s.scales.map((x) => (
        <View key={x.id} style={st.block}>
          <View style={st.blockHead}>
            <View style={st.flex}>
              <Text style={st.blockTitle}>{x.name}</Text>
              <Text style={st.small}>{`${labelOf(SCALE_KINDS, x.kind)} · Used by ${x.level || 'no level'} · Pass mark ${x.pass_mark}%`}</Text>
            </View>
            <StatePill label={x.is_active ? 'In use' : 'Not in use'} tone={x.is_active ? 'green' : 'grey'} />
            <MiniBtn label="Edit" icon="edit" onPress={() => onOpen('scale', x.id)} />
          </View>
          <View style={st.bands}>
            {x.bands.map((b, i) => (
              <View key={b.label} style={st.bandItem}>
                <BandBadge label={b.label} index={i} />
                <Text style={st.small}>{`${b.min}–${b.max}% · ${b.descriptor}`}</Text>
              </View>
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}

export function CompetenciesTab({ s, onOpen }: TabProps) {
  const frameworks = useMemo(() => orderedFrameworks(s), [s]);
  return (
    <View style={st.tab}>
      <View style={st.bar}>
        <Text style={[st.note, st.flex]}>Rubrics teachers mark tasks against. Each says whether it is the curriculum’s own score grid, Maple’s adaptation or the school’s own.</Text>
        <MiniBtn label="Add Framework" icon="plus" onPress={() => onOpen('framework', 0)} />
      </View>
      {frameworks.length === 0 ? <Text style={st.note}>No competency framework yet.</Text> : null}
      {frameworks.map((f) => (
        <View key={f.id} style={st.block}>
          <View style={st.blockHead}>
            <View style={st.flex}>
              <Text style={st.blockTitle}>{f.name}</Text>
              <Text style={st.small}>{[f.level, f.levels.length ? `Levels ${f.levels.join(', ')}` : '', f.used_for.map((u) => labelOf(FRAMEWORK_USES, u)).join(', ')].filter(Boolean).join(' · ')}</Text>
            </View>
            <StatePill label={sourceLabel(f.source, s.school.country)} tone={f.source === 'ncdc' ? 'green' : f.source === 'maple' ? 'blue' : 'amber'} />
            <StatePill label={f.is_active ? 'In use' : 'Not in use'} tone={f.is_active ? 'green' : 'grey'} />
            <MiniBtn label="Edit" icon="edit" onPress={() => onOpen('framework', f.id)} />
          </View>
          {f.areas.map((a) => (
            <Text key={a.name} style={st.area}>
              <Text style={st.areaName}>{a.name}</Text>
              {a.description ? ` · ${a.description}` : ''}
            </Text>
          ))}
        </View>
      ))}
    </View>
  );
}

const st = StyleSheet.create({
  tab: { gap: Space.md },
  flex: { flex: 1, minWidth: 0 },
  section: { gap: Space.xs },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Space.sm, minHeight: 40 },
  sectionTitle: { ...TypeScale.cardTitle, color: Maple.navy },
  note: { ...TypeScale.bodySecondary, color: Maple.body },
  small: { ...TypeScale.meta, color: Maple.secondary },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Space.sm, flexWrap: 'wrap' },
  barPhone: { flexDirection: 'column', alignItems: 'stretch' },
  progress: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  progressBar: { flex: 1 },
  block: { padding: Space.md, gap: Space.sm, borderRadius: Radii.card, borderWidth: 1, borderColor: Maple.border },
  blockHead: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, flexWrap: 'wrap' },
  blockTitle: { ...TypeScale.cardTitle, color: Maple.navy },
  bands: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.md },
  bandItem: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  area: { ...TypeScale.bodySecondary, color: Maple.body },
  areaName: { fontWeight: '600', color: Maple.navy },
});
