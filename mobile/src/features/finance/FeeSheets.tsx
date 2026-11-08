import { useState } from 'react';

import { Body, Chip, ChipRow, ErrorText, Field } from '@/components/ui';
import { Sheet, SheetButton } from '@/components/ui/Sheet';
import { formatMoney, type Invoice, parseAmount, type SchoolChoice } from '@/lib/finance/fees';
import { useAddFeeItem, useFeeItems, useGenerateInvoices, useRecordPayment } from '@/lib/finance/queries';
import { parseDueDay, parsePastDay } from '@/lib/format/dates';
import { useClasses, useClassLevels } from '@/lib/school/queries';
import { useTerms } from '@/lib/school/timetable-queries';
import { toast } from '@/lib/toast';

/** The pop-up forms on the designed Fees page: each saves through the finance API. */

interface SheetProps {
  school: SchoolChoice;
  visible: boolean;
  onClose: () => void;
}

/** How many open invoices the payment form lists before asking for a name. */
const MATCHES = 8;

/** Name a fee, its amount, and (if it isn't for everyone) the grade and term it applies to. */
export function AddFeeSheet({ school, visible, onClose }: SheetProps) {
  const add = useAddFeeItem();
  const levels = useClassLevels();
  const terms = useTerms();
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [level, setLevel] = useState<number | null>(null);
  const [term, setTerm] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const schoolTerms = (terms.data ?? []).filter((t) => t.institution === school.id);

  const close = () => {
    setName('');
    setAmount('');
    setLevel(null);
    setTerm(null);
    setProblem(null);
    onClose();
  };

  const save = () => {
    const minor = parseAmount(amount);
    if (!name.trim()) return setProblem('Give the fee a name, for example Tuition.');
    if (!minor) return setProblem('Enter the amount in whole shillings, for example 450,000.');
    setProblem(null);
    add.mutate(
      { school: school.id, name: name.trim(), amount_minor: minor, currency: 'UGX', ...(level !== null ? { class_level: level } : {}), ...(term !== null ? { term } : {}) },
      {
        onSuccess: (fee) => {
          toast(`${fee.name} added at ${formatMoney(fee.amount_minor, fee.currency)}.`);
          close();
        },
        onError: (e) => setProblem(e.message),
      },
    );
  };

  return (
    <Sheet visible={visible} title="Add a fee item" onClose={close}>
      <Field label="Fee name" value={name} onChangeText={setName} placeholder="Tuition" />
      <Field label="Amount (UGX)" value={amount} onChangeText={setAmount} keyboardType="number-pad" placeholder="450,000" />
      <Body muted>Which grade pays it</Body>
      <ChipRow>
        <Chip label="All grades" selected={level === null} onPress={() => setLevel(null)} />
        {(levels.data ?? []).map((l) => (
          <Chip key={l.id} label={l.name} selected={level === l.id} onPress={() => setLevel(l.id)} />
        ))}
      </ChipRow>
      <Body muted>Which term</Body>
      <ChipRow>
        <Chip label="Every term" selected={term === null} onPress={() => setTerm(null)} />
        {schoolTerms.map((t) => (
          <Chip key={t.id} label={t.name} selected={term === t.id} onPress={() => setTerm(t.id)} />
        ))}
      </ChipRow>
      <ErrorText message={problem} />
      <SheetButton primary label={add.isPending ? 'Saving…' : 'Add fee'} onPress={save} disabled={add.isPending} />
    </Sheet>
  );
}

/** Bill one class for the fees chosen; the API skips learners already billed this term and tells each family. */
export function InvoiceClassSheet({ school, visible, onClose, fee = null }: SheetProps & { fee?: number | null }) {
  const items = useFeeItems(school.id);
  const classes = useClasses();
  const generate = useGenerateInvoices();
  const [classId, setClassId] = useState<number | null>(null);
  const [chosen, setChosen] = useState<readonly number[]>(fee === null ? [] : [fee]);
  const [due, setDue] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const schoolClasses = (classes.data ?? []).filter((c) => c.institution === school.id);
  const fees = items.data ?? [];
  const total = fees.filter((f) => chosen.includes(f.id)).reduce((n, f) => n + f.amount_minor, 0);

  const close = () => {
    setClassId(null);
    setChosen([]);
    setDue('');
    setProblem(null);
    onClose();
  };

  const submit = () => {
    if (classId === null) return setProblem('Choose the class to bill.');
    if (chosen.length === 0) return setProblem('Choose at least one fee.');
    const day = due.trim() ? parseDueDay(due) : null;
    if (day && 'error' in day) return setProblem(day.error);
    setProblem(null);
    generate.mutate(
      { class: classId, fee_items: [...chosen], ...(day ? { due_date: day.iso.slice(0, 10) } : {}) },
      {
        onSuccess: (res) => {
          toast(`Created ${res.created} invoice${res.created === 1 ? '' : 's'}${res.skipped ? `; ${res.skipped} learner${res.skipped === 1 ? ' was' : 's were'} already billed` : ''}. Each family has a note in the app.`);
          close();
        },
        onError: (e) => setProblem(e.message),
      },
    );
  };

  return (
    <Sheet visible={visible} title="Invoice a class" onClose={close}>
      {schoolClasses.length === 0 ? <Body muted>This school has no classes yet. Add classes first, then bill them.</Body> : null}
      {fees.length === 0 ? <Body muted>Add a fee item first: there is nothing to bill yet.</Body> : null}
      <Body muted>Class</Body>
      <ChipRow>
        {schoolClasses.map((c) => (
          <Chip key={c.id} label={c.title} selected={classId === c.id} onPress={() => setClassId(c.id)} />
        ))}
      </ChipRow>
      <Body muted>Fees to include</Body>
      <ChipRow>
        {fees.map((f) => (
          <Chip key={f.id} label={`${f.name} · ${formatMoney(f.amount_minor, f.currency)}`} selected={chosen.includes(f.id)} onPress={() => setChosen((cur) => (cur.includes(f.id) ? cur.filter((x) => x !== f.id) : [...cur, f.id]))} />
        ))}
      </ChipRow>
      <Field label="Due day (DD/MM/YYYY, optional)" value={due} onChangeText={setDue} placeholder="30/11/2026" autoCorrect={false} />
      {total > 0 ? <Body>{`Each learner is billed ${formatMoney(total, 'UGX')}.`}</Body> : null}
      <ErrorText message={problem} />
      <SheetButton primary label={generate.isPending ? 'Creating…' : 'Create invoices'} onPress={submit} disabled={generate.isPending} />
    </Sheet>
  );
}

/** Cash or a bank deposit brought to the bursar, against one learner's open invoice. */
export function RecordPaymentSheet({ school, visible, onClose, invoices }: SheetProps & { invoices: readonly Invoice[] }) {
  const record = useRecordPayment();
  const [search, setSearch] = useState('');
  const [invoiceId, setInvoiceId] = useState<number | null>(null);
  const [method, setMethod] = useState<'cash' | 'bank'>('cash');
  const [amount, setAmount] = useState('');
  const [received, setReceived] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const open = invoices.filter((i) => i.school === school.id && i.status !== 'void' && i.balance_minor > 0);
  const query = search.trim().toLowerCase();
  const matches = open.filter((i) => !query || i.student_name.toLowerCase().includes(query) || i.number.toLowerCase().includes(query)).slice(0, MATCHES);
  const inv = open.find((i) => i.id === invoiceId) ?? null;

  const close = () => {
    setSearch('');
    setInvoiceId(null);
    setMethod('cash');
    setAmount('');
    setReceived('');
    setProblem(null);
    onClose();
  };

  const submit = () => {
    if (!inv) return setProblem('Choose the learner who paid.');
    const minor = parseAmount(amount);
    if (!minor || minor > inv.balance_minor) return setProblem(`Enter an amount up to ${formatMoney(inv.balance_minor, inv.currency)}.`);
    const day = received.trim() ? parsePastDay(received) : null;
    if (day && 'error' in day) return setProblem(day.error);
    setProblem(null);
    record.mutate(
      { invoice: inv.id, amount_minor: minor, method, ...(day ? { received_on: day.day } : {}) },
      {
        onSuccess: (p) => {
          toast(`Recorded ${formatMoney(p.amount_minor, p.currency)} for ${p.student_name}. Receipt ${p.receipt_number}.`);
          close();
        },
        onError: (e) => setProblem(e.message),
      },
    );
  };

  return (
    <Sheet visible={visible} title="Record a payment" onClose={close}>
      {open.length === 0 ? <Body muted>No learner owes anything right now.</Body> : null}
      <Field label="Learner or invoice number" value={search} onChangeText={setSearch} placeholder="Ruth Adong" autoCorrect={false} />
      <ChipRow>
        {matches.map((i) => (
          <Chip key={i.id} label={`${i.student_name} · ${formatMoney(i.balance_minor, i.currency)} owed`} selected={inv?.id === i.id} onPress={() => setInvoiceId(i.id)} />
        ))}
      </ChipRow>
      <Body muted>How they paid</Body>
      <ChipRow>
        <Chip label="Cash" selected={method === 'cash'} onPress={() => setMethod('cash')} />
        <Chip label="Bank deposit" selected={method === 'bank'} onPress={() => setMethod('bank')} />
      </ChipRow>
      <Field label="Amount (UGX)" value={amount} onChangeText={setAmount} keyboardType="number-pad" placeholder={inv ? String(inv.balance_minor) : '200,000'} />
      {inv ? <Body muted>{`Up to ${formatMoney(inv.balance_minor, inv.currency)} on ${inv.number}.`}</Body> : null}
      <Field label="Day received (DD/MM/YYYY, leave empty for today)" value={received} onChangeText={setReceived} placeholder="05/11/2026" autoCorrect={false} />
      <ErrorText message={problem} />
      <SheetButton primary label={record.isPending ? 'Recording…' : 'Record payment'} onPress={submit} disabled={record.isPending} />
    </Sheet>
  );
}
