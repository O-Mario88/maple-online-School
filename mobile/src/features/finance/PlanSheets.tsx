import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Body, Button, Chip, ChipRow, ErrorText, Field, IconButton } from '@/components/ui';
import { Sheet, SheetButton } from '@/components/ui/Sheet';
import { formatMoney, type Invoice, parseAmount, type SchoolChoice } from '@/lib/finance/fees';
import { type Bursary, type Installment, useAwardBursary, useCreateBursary, useSetInstallments } from '@/lib/finance/queries';
import { parseDay, typedDay } from '@/lib/format/dates';
import { toast } from '@/lib/toast';

/** The designed Fees page's installment plan and bursary forms; each saves through the finance API. */

interface Term {
  id: number;
  name: string;
}

interface Row {
  title: string;
  due: string;
  percent: string;
}

const MAX_ROWS = 12;
const MATCHES = 8;
const blank = (n: number): Row => ({ title: `Installment ${n}`, due: '', percent: '' });

/** Set a term's installment deadlines: what share of each invoice falls due on which day. */
export function InstallmentsSheet({ school, terms, plan, term: start, visible, onClose }: { school: SchoolChoice; terms: readonly Term[]; plan: readonly Installment[]; term: number | null; visible: boolean; onClose: () => void }) {
  const [term, setTerm] = useState<number | null>(start ?? terms[0]?.id ?? null);
  return (
    <Sheet visible={visible} title="Installment deadlines" onClose={onClose}>
      {terms.length === 0 ? <Body muted>Add the school’s terms first; a plan belongs to a term.</Body> : null}
      <ChipRow>
        {terms.map((t) => (
          <Chip key={t.id} label={t.name} selected={term === t.id} onPress={() => setTerm(t.id)} />
        ))}
      </ChipRow>
      {term !== null ? <PlanEditor key={term} school={school} term={term} plan={plan.filter((p) => p.term === term)} onDone={onClose} /> : null}
    </Sheet>
  );
}

function PlanEditor({ school, term, plan, onDone }: { school: SchoolChoice; term: number; plan: readonly Installment[]; onDone: () => void }) {
  const save = useSetInstallments();
  const [rows, setRows] = useState<readonly Row[]>(plan.length ? plan.map((p) => ({ title: p.title, due: typedDay(p.due_date), percent: String(p.percent) })) : [blank(1)]);
  const [problem, setProblem] = useState<string | null>(null);
  const total = rows.reduce((n, r) => n + (Number(r.percent) || 0), 0);
  const edit = (i: number, patch: Partial<Row>) => setRows((all) => all.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  const submit = () => {
    const items: { title: string; due_date: string; percent: number }[] = [];
    for (const r of rows) {
      const day = parseDay(r.due);
      if ('error' in day) return setProblem(`${r.title || 'An installment'}: ${day.error}`);
      items.push({ title: r.title.trim(), due_date: day.day, percent: Number(r.percent) });
    }
    setProblem(null);
    save.mutate(
      { school: school.id, term, items },
      {
        onSuccess: (saved) => {
          toast(saved.length ? `Saved ${saved.length} installments. Arrears now follow the plan.` : 'Plan cleared: each invoice’s own due date applies.');
          onDone();
        },
        onError: (e) => setProblem(e.message),
      },
    );
  };

  return (
    <>
      {rows.map((r, i) => (
        <View key={i} style={styles.row}>
          <View style={styles.flex}>
            <Field label={`Installment ${i + 1}`} value={r.title} onChangeText={(title) => edit(i, { title })} />
            <View style={styles.pair}>
              <View style={styles.flex}>
                <Field label="Due (DD/MM/YYYY)" value={r.due} onChangeText={(due) => edit(i, { due })} placeholder="15/01/2026" autoCorrect={false} />
              </View>
              <View style={styles.percent}>
                <Field label="Share (%)" value={r.percent} onChangeText={(percent) => edit(i, { percent })} keyboardType="number-pad" placeholder="40" />
              </View>
            </View>
          </View>
          <IconButton icon="close" label={`Remove installment ${i + 1}`} onPress={() => setRows((all) => all.filter((_, j) => j !== i))} />
        </View>
      ))}
      {rows.length < MAX_ROWS ? <Button variant="ghost" icon="plus" label="Add an installment" onPress={() => setRows((all) => [...all, blank(all.length + 1)])} /> : null}
      <Body muted>{rows.length ? `The shares add up to ${total}%. They must make 100%.` : 'No installments: each invoice’s own due date applies.'}</Body>
      <ErrorText message={problem} />
      <SheetButton primary label={save.isPending ? 'Saving…' : 'Save the plan'} onPress={submit} disabled={save.isPending} />
    </>
  );
}

/** Award a bursary to a learner's invoice, or set up a new bursary. */
export function BursarySheet({ school, bursaries, invoices, bursary: start, visible, onClose }: { school: SchoolChoice; bursaries: readonly Bursary[]; invoices: readonly Invoice[]; bursary: number | null; visible: boolean; onClose: () => void }) {
  return (
    <Sheet visible={visible} title="Scholarships and bursaries" onClose={onClose}>
      {bursaries.length ? <AwardForm key={start ?? 0} bursaries={bursaries} invoices={invoices.filter((i) => i.school === school.id)} start={start} onDone={onClose} /> : null}
      <NewBursaryForm school={school} first={bursaries.length === 0} />
    </Sheet>
  );
}

function AwardForm({ bursaries, invoices, start, onDone }: { bursaries: readonly Bursary[]; invoices: readonly Invoice[]; start: number | null; onDone: () => void }) {
  const award = useAwardBursary();
  const [bursary, setBursary] = useState<number>(start ?? bursaries[0].id);
  const [search, setSearch] = useState('');
  const [invoice, setInvoice] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const query = search.trim().toLowerCase();
  const open = invoices.filter((i) => i.status !== 'void' && i.balance_minor > 0 && (!query || i.student_name.toLowerCase().includes(query))).slice(0, MATCHES);
  const b = bursaries.find((x) => x.id === bursary);

  const submit = () => {
    if (invoice === null) return setProblem('Choose the learner the bursary is for.');
    setProblem(null);
    award.mutate(
      { bursary, invoice },
      {
        onSuccess: (a) => {
          toast(`${formatMoney(a.amount_minor, a.currency)} waived. The family has a note in the app.`);
          onDone();
        },
        onError: (e) => setProblem(e.message),
      },
    );
  };

  return (
    <>
      <Body>Award a bursary</Body>
      <ChipRow>
        {bursaries.map((x) => (
          <Chip key={x.id} label={x.name} selected={x.id === bursary} onPress={() => setBursary(x.id)} />
        ))}
      </ChipRow>
      {b ? <Body muted>{`${b.percent}% of ${b.applies_to === 'tuition' ? 'tuition' : 'all fees'} · ${formatMoney(b.budget_minor - b.awarded_minor, b.currency)} of ${formatMoney(b.budget_minor, b.currency)} left`}</Body> : null}
      <Field label="Learner" value={search} onChangeText={setSearch} placeholder="Ruth Adong" autoCorrect={false} />
      <ChipRow>
        {open.map((i) => (
          <Chip key={i.id} label={`${i.student_name} · ${formatMoney(i.balance_minor, i.currency)} owed`} selected={invoice === i.id} onPress={() => setInvoice(i.id)} />
        ))}
      </ChipRow>
      <ErrorText message={problem} />
      <SheetButton primary label={award.isPending ? 'Awarding…' : 'Award the bursary'} onPress={submit} disabled={award.isPending} />
    </>
  );
}

function NewBursaryForm({ school, first }: { school: SchoolChoice; first: boolean }) {
  const create = useCreateBursary();
  const [name, setName] = useState('');
  const [percent, setPercent] = useState('');
  const [covers, setCovers] = useState<'tuition' | 'all'>('tuition');
  const [budget, setBudget] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  const submit = () => {
    const share = Number(percent);
    const minor = parseAmount(budget);
    if (!name.trim()) return setProblem('Name the bursary, for example Bright Futures Bursary.');
    if (!Number.isInteger(share) || share < 1 || share > 100) return setProblem('A bursary covers from 1% to 100%.');
    if (!minor) return setProblem('Set its budget in whole shillings, for example 5,400,000.');
    setProblem(null);
    create.mutate(
      { school: school.id, name: name.trim(), percent: share, applies_to: covers, budget_minor: minor },
      {
        onSuccess: () => {
          toast(`${name.trim()} is set up. Award it to learners from the list.`);
          setName('');
          setPercent('');
          setBudget('');
        },
        onError: (e) => setProblem(e.message),
      },
    );
  };

  return (
    <>
      <Body>{first ? 'Set up the school’s first bursary' : 'A new bursary'}</Body>
      <Field label="Name" value={name} onChangeText={setName} placeholder="Bright Futures Bursary" />
      <Field label="Covers (%)" value={percent} onChangeText={setPercent} keyboardType="number-pad" placeholder="50" />
      <ChipRow>
        <Chip label="Tuition" selected={covers === 'tuition'} onPress={() => setCovers('tuition')} />
        <Chip label="All fees" selected={covers === 'all'} onPress={() => setCovers('all')} />
      </ChipRow>
      <Field label="Budget (UGX)" value={budget} onChangeText={setBudget} keyboardType="number-pad" placeholder="5,400,000" />
      <ErrorText message={problem} />
      <SheetButton label={create.isPending ? 'Creating…' : 'Create the bursary'} onPress={submit} disabled={create.isPending} />
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  pair: { flexDirection: 'row', gap: 8 },
  percent: { width: 110 },
});
