/** The Scenario & tasks tab: the real-life situation, its table, the tasks in order, and the evidence learners hand in. */
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Maple, Radii, Space } from '@/constants/maple';
import { ui } from '@/features/learner/activity/page-style';
import { IconTap, PageButton, TextBox } from '@/features/learner/activity/parts';
import { SelectBox } from '@/features/teacher/marking/marking-parts';

import { copyTask, dropTask, type FormTask, freshId, labelOf, moveTask, type Table, toggled } from './form-page';
import { AddLink, CellBox, FormCard, Half, Pair, TickGrid } from './form-parts';
import type { FormState } from './useActivityForm';

const MAX_TASKS = 10;
const MAX_COLUMNS = 4;
const NONE = { key: '', label: 'None' } as const;

function TableEditor({ table, onChange }: { table: Table; onChange: (table: Table | null) => void }) {
  const { columns, rows } = table;
  const setCell = (row: number, at: number, text: string) => onChange({ ...table, rows: rows.map((r, i) => (i === row ? { ...r, cells: r.cells.map((c, j) => (j === at ? text : c)) } : r)) });
  return (
    <View style={ui.stack}>
      <Text style={ui.label}>Supporting information</Text>
      <ScrollView horizontal contentContainerStyle={styles.tableScroll}>
        <View style={styles.table}>
          <View style={styles.tr}>
            <Text style={[ui.label, styles.corner]}>Item</Text>
            {columns.map((c, i) => (
              <CellBox key={i} bold label={`Column ${i + 1} name`} value={c} onChange={(text) => onChange({ ...table, columns: columns.map((x, j) => (j === i ? text : x)) })} />
            ))}
            <View style={styles.rowEnd} />
          </View>
          {rows.map((r, i) => (
            <View key={i} style={styles.tr}>
              <CellBox bold label={`Row ${i + 1} name`} value={r.label} onChange={(label) => onChange({ ...table, rows: rows.map((x, j) => (j === i ? { ...x, label } : x)) })} />
              {r.cells.map((c, j) => (
                <CellBox key={j} label={`${r.label || `Row ${i + 1}`}, ${columns[j] || `column ${j + 1}`}`} value={c} onChange={(text) => setCell(i, j, text)} />
              ))}
              <View style={styles.rowEnd}>
                <IconTap icon="trash" label={`Remove row ${i + 1}`} onPress={() => onChange(rows.length === 1 ? null : { ...table, rows: rows.filter((_, j) => j !== i) })} />
              </View>
            </View>
          ))}
        </View>
      </ScrollView>
      <View style={ui.wrap}>
        <AddLink label="Add row" onPress={() => onChange({ ...table, rows: [...rows, { label: '', cells: columns.map(() => '') }] })} />
        {columns.length < MAX_COLUMNS ? <AddLink label="Add column" onPress={() => onChange({ columns: [...columns, ''], rows: rows.map((r) => ({ ...r, cells: [...r.cells, ''] })) })} /> : null}
      </View>
    </View>
  );
}

function TaskRow({ s, task, at }: { s: FormState; task: FormTask; at: number }) {
  const [open, setOpen] = useState(task.text === '');
  const { draft, change, source } = s;
  const { lists } = source;
  const set = (patch: Partial<FormTask>) => change({ tasks: draft.tasks.map((t) => (t.id === task.id ? { ...t, ...patch } : t)) });
  const outcome = labelOf(lists.outcomes, task.outcome);
  const resource = labelOf(lists.resources, task.resource);
  const n = at + 1;
  return (
    <View style={styles.task}>
      <View style={styles.taskHead}>
        <View style={ui.number}>
          <Text style={ui.numberText}>{String(n)}</Text>
        </View>
        <View style={styles.taskWords}>
          <Text style={ui.strong}>{task.text || 'New task'}</Text>
          <Text style={ui.quiet}>{[outcome || 'No outcome linked', resource].filter(Boolean).join(' · ')}</Text>
        </View>
        <View style={styles.tools}>
          {at > 0 ? <IconTap icon="arrowUp" label={`Move task ${n} up`} onPress={() => change({ tasks: moveTask(draft.tasks, at, -1) })} /> : null}
          {at < draft.tasks.length - 1 ? <IconTap icon="arrowDown" label={`Move task ${n} down`} onPress={() => change({ tasks: moveTask(draft.tasks, at, 1) })} /> : null}
          <IconTap icon={open ? 'chevronUp' : 'edit'} label={open ? `Close task ${n}` : `Edit task ${n}`} onPress={() => setOpen(!open)} />
          {draft.tasks.length < MAX_TASKS ? <IconTap icon="copy" label={`Duplicate task ${n}`} onPress={() => change({ tasks: copyTask(draft.tasks, at) })} /> : null}
          <IconTap icon="trash" label={`Remove task ${n}`} onPress={() => change({ tasks: dropTask(draft.tasks, at) })} />
        </View>
      </View>
      {open ? (
        <View style={ui.stack}>
          <TextBox label={`Task ${n}`} tall maxLength={400} value={task.text} onChangeText={(text) => set({ text })} />
          <Pair>
            <Half>
              <SelectBox showLabel label="Learning outcome" value={task.outcome} options={[NONE, ...lists.outcomes.filter((o) => draft.outcomes.includes(o.key))]} onChange={(key) => set({ outcome: key })} />
            </Half>
            <Half>
              <SelectBox showLabel label="Resource" value={task.resource} options={[NONE, ...lists.resources]} onChange={(key) => set({ resource: key })} />
            </Half>
          </Pair>
        </View>
      ) : null}
    </View>
  );
}

export function ScenarioTab({ s }: { s: FormState }) {
  const { draft, change, source } = s;
  return (
    <>
      <FormCard title="Scenario" icon="globe" note="A situation learners could meet in real life, and what they need to know about it.">
        <TextBox label="The situation" tall maxLength={4000} value={draft.situation} onChangeText={(situation) => change({ situation })} />
        {draft.table ? <TableEditor table={draft.table} onChange={(table) => change({ table })} /> : <AddLink label="Add a table" onPress={() => change({ table: { columns: ['', ''], rows: [{ label: '', cells: ['', ''] }] } })} />}
      </FormCard>
      <FormCard title="What learners do" icon="list" note="Marks are set on Assessment, so a task is never marked twice.">
        {draft.tasks.map((t, i) => (
          <TaskRow key={t.id} s={s} task={t} at={i} />
        ))}
        {draft.tasks.length < MAX_TASKS ? <View style={ui.row}><PageButton look="quiet" icon="plus" label="Add task" onPress={() => change({ tasks: [...draft.tasks, { id: freshId(draft.tasks, 't'), text: '', outcome: '', prompt: '', resource: '' }] })} /></View> : null}
      </FormCard>
      <FormCard title="Expected evidence" icon="folder">
        <TickGrid label="Learners hand in" options={source.lists.evidence} chosen={draft.evidence} onToggle={(key) => change({ evidence: toggled(draft.evidence, key) })} />
      </FormCard>
    </>
  );
}

const styles = StyleSheet.create({
  tableScroll: { flexGrow: 1 },
  table: { flexGrow: 1, minWidth: 460, gap: Space.xs },
  tr: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  corner: { flex: 1, paddingHorizontal: Space.xs },
  rowEnd: { width: 40 },
  task: { gap: Space.md, padding: Space.sm, borderRadius: Radii.controlLarge, borderWidth: 1, borderColor: Maple.border },
  taskHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Space.sm },
  taskWords: { flexGrow: 1, flexShrink: 1, flexBasis: 200, minWidth: 200 },
  tools: { flexDirection: 'row', marginLeft: 'auto' },
});
