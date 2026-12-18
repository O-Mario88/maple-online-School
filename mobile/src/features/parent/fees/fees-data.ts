/**
 * The real Fees & learning progress page's data: the API's term progress (GET /parent/children/{id}/term-progress/),
 * the child's invoices and the term invoice's payments, mapped onto the shape the design draws (ParentFeesData).
 */
import type { FeePayment, LearningReport, ParentFeesData } from '@/features/portal/portalTypes';
import type { components } from '@/lib/api/schema';
import type { Invoice, Payment } from '@/lib/finance/fees';
import { levelLabel } from '@/features/learner/subjects/subject-library';
import { paymentMethodLabel } from '@/lib/finance/fees-overview';

export type TermProgress = components['schemas']['TermProgress'];
export type MonthlyReport = components['schemas']['MonthlyReport'];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

/** "Term 3 2026" as the design writes it: "Term 3, 2026". */
export function termLabel(name: string): string {
  return name.replace(/,?\s+(\d{4})$/, ', $1');
}

function isoDay(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** "2026-11-15" as "15 Nov". */
function dayMonth(iso: string): string {
  const [, m, d] = iso.split('-').map(Number);
  return m && d ? `${d} ${MONTHS[m - 1]}` : iso;
}

/** A payment's day as "10 Nov 2026". */
function paidDay(p: Payment): string {
  const d = new Date(p.completed_at ?? p.created_at);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** The child's invoice for the term (not a voided one), if the school has billed it. */
export function termInvoice(invoices: readonly Invoice[], term: number): Invoice | undefined {
  return invoices.find((i) => i.term === term && i.status !== 'void');
}

/** The month's report (GET /parent/children/{id}/monthly-report/) as the report card draws it. */
export function adaptReport(r: MonthlyReport): LearningReport {
  return {
    month: r.month_name.replace(/\s+\d{4}$/, ''),
    monthName: r.month_name,
    mastered: r.mastered,
    improvements: r.improvements.map((m) => ({ subject: m.subject, from: Math.round(m.from_pct), to: Math.round(m.to_pct) })),
    feedback: r.feedback.map((fb) => ({ ...fb, date: dayMonth(fb.date) })),
    support: r.support,
  };
}

export function adaptFees({
  progress,
  invoices,
  payments,
  report = null,
  today,
}: {
  progress: TermProgress;
  invoices: readonly Invoice[];
  payments: readonly Payment[];
  report?: MonthlyReport | null;
  today: Date;
}): ParentFeesData {
  const inv = termInvoice(invoices, progress.term.id);
  const due = inv?.due_date ?? '';
  const history: FeePayment[] = payments.map((p) => ({ id: p.id, date: paidDay(p), method: paymentMethodLabel(p.method), amount: p.amount_minor }));
  const h = progress.highlight;
  return {
    learner: progress.child_full_name,
    level: levelLabel(progress.level),
    term: termLabel(progress.term.name),
    terms: progress.terms.map((t) => termLabel(t.name)),
    currency: inv?.currency ?? 'UGX',
    invoice: inv
      ? {
          number: inv.number,
          lines: inv.lines.map((l) => ({ label: l.description, amount: l.amount_minor })),
          total: inv.total_minor,
          paid: inv.paid_minor,
          balance: inv.balance_minor,
          due: due ? dayMonth(due) : '',
          overdue: inv.balance_minor > 0 && due !== '' && due < isoDay(today),
        }
      : { number: '', lines: [], total: 0, paid: 0, balance: 0, due: '', overdue: false },
    payments: inv ? history : [],
    highlight: h ? { subject: h.subject, from: Math.round(h.from_pct), to: Math.round(h.to_pct) } : null,
    prompt: progress.home_prompt,
    learning: {
      liveAttended: progress.live_attended,
      liveHeld: progress.live_held,
      skills: progress.skills_mastered,
      passed: progress.assignments_passed,
      marked: progress.assignments_marked,
      books: progress.books_read,
    },
    report: report ? adaptReport(report) : null,
  };
}
