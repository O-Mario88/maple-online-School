/**
 * Admissions & Leads (school admin › Admissions) on the Go API: the page's answer (GET /api/v1/schools/{school}/admissions/)
 * mapped onto the shape the approved design draws, and the export it saves. The tabs, labels and icons are the
 * design's; every figure, inquiry and campaign is the API's.
 */
import type { components } from '@/lib/api/schema';
import { csv } from '@/lib/files/csv';
import type { IconName } from '@/lib/icons';
import { coverSource } from '@/lib/library/library';
import { conversionRate } from '@/features/school/growth/growth';
import type { AdmissionsHub, DesignInquiry, Growth } from '@/features/school/admissions/AdmissionsViews';

import { termLabel } from './term-names';

type Page = components['schemas']['AdmissionsPage'];
type Kpi = AdmissionsHub['kpis'][number];
/** An exported inquiry, as POST …/admissions/exports/ answers it. */
export interface ExportRow {
  ref: string;
  name: string;
  level: string;
  program: string;
  date: string;
  stage: string;
  phone: string;
  email: string;
}

const TABS = ['Overview', 'Inquiries', 'Applications', 'Enrolments', 'Campaigns', 'Conversion Reports'];
const TAB_ICONS: readonly IconName[] = ['clock', 'help', 'clipboard', 'cap', 'rocket', 'columns'];
const KPIS: readonly Omit<Kpi, 'now' | 'before'>[] = [
  { key: 'inquiries', label: 'New Inquiries', icon: 'people', tone: 'purple' },
  { key: 'started', label: 'Applications Started', icon: 'clipboard', tone: 'purple' },
  { key: 'submitted', label: 'Applications Submitted', icon: 'doc', tone: 'blue' },
  { key: 'accepted', label: 'Admissions Accepted', icon: 'shield', tone: 'green' },
  { key: 'enrolled', label: 'Enrolments Confirmed', icon: 'cap', tone: 'purple' },
];
/** The funnel's steps as the design names them, by the API's key. */
const FUNNEL: readonly { key: string; api: Page['funnel'][number]['key']; label: string }[] = [
  { key: 'impressions', api: 'impressions', label: 'Recommendation Impressions' },
  { key: 'visits', api: 'visits', label: 'Profile Visits' },
  { key: 'admissions', api: 'admissions_visits', label: 'Admissions Page Visits' },
  { key: 'started', api: 'started', label: 'Application Started' },
  { key: 'submitted', api: 'submitted', label: 'Application Submitted' },
  { key: 'enrolled', api: 'enrolled', label: 'Confirmed Enrolments' },
];

const APPLICATION_STATUS: Record<Page['applications'][number]['status'], string> = { submitted: 'Submitted', admitted: 'Place offered', declined: 'Declined', enrolled: 'Enrolled' };

/** "Term 3 2026" as the design writes it, "Term 3, 2026"; other names as they are. */
export { termLabel };

export interface AdmissionsDesign {
  hub: AdmissionsHub;
  growth: Growth;
  /** The term shown, as the term picker names it, and each term's id by that name. */
  term: string;
  termIds: Readonly<Record<string, number>>;
}

export function admissionsDesign(p: Page, apiBase: string): AdmissionsDesign {
  const school = String(p.school);
  const terms = p.terms.map((t) => termLabel(t.name));
  const inquiries: DesignInquiry[] = p.inquiries.map((i) => ({
    id: i.id,
    ref: i.ref,
    name: i.name,
    level: i.level,
    program: i.program,
    date: i.date,
    stage: i.stage,
    school,
    consent: i.consent ? { school, purpose: i.consent.purpose, channels: i.consent.channels, status: i.consent.status, at: i.consent.at } : null,
    contact: i.contact,
  }));
  const applications: DesignInquiry[] = p.applications.map((a) => ({
    ref: a.reference,
    name: a.name,
    level: a.applying_for,
    program: a.applying_for,
    date: a.date,
    stage: a.status === 'enrolled' ? 'Enrolled' : a.status === 'declined' ? 'Declined' : 'Applied',
    school,
    // Sending an application is the family's consent to this school using what is in it.
    consent: { school, purpose: 'Application for admission', channels: [], status: 'granted', at: a.date },
    contact: {},
    application: { id: a.id, status: APPLICATION_STATUS[a.status] },
  }));
  const counts = new Map(p.funnel.map((f) => [f.key, f.count]));
  return {
    hub: {
      terms,
      tabs: TABS,
      tabIcons: TAB_ICONS,
      viewer: { school, role: 'admin', name: p.viewer },
      kpis: KPIS.map((k) => ({ ...k, ...p.kpis[k.key as keyof Page['kpis']] })),
      conversionBefore: conversionRate(p.kpis.enrolled.before, p.unique_visitors.before),
      stageTotals: p.stage_totals,
      inquiries,
      applications,
      campaigns: p.campaigns.map((c) => ({ ...c, id: String(c.id), photo: coverSource(c.photo, apiBase) })),
    },
    growth: { funnel: FUNNEL.map((f) => ({ key: f.key, label: f.label, count: counts.get(f.api) ?? 0 })), uniqueVisitors: p.unique_visitors.now },
    term: termLabel(p.terms.find((t) => t.id === p.term)?.name ?? terms[0] ?? ''),
    termIds: Object.fromEntries(p.terms.map((t) => [termLabel(t.name), t.id])),
  };
}

/** The exported inquiries as CSV: contact details blank wherever the family didn't authorise them. */
export function admissionsCsv(rows: readonly ExportRow[]): string {
  const head = ['Reference', 'Name', 'Level', 'Program', 'Inquiry Date', 'Stage', 'Phone', 'Email'];
  return csv([head, ...rows.map((r) => [r.ref, r.name, r.level, r.program, r.date, r.stage, r.phone, r.email])]);
}
