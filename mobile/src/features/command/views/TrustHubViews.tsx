import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { CheckDot, CmdSelect, CmdStat, CountTabs, Flag, Initials, KpiGrid, OutlineBtn, PageStrip, PersonCell, PhotoDot, PrimaryBtn, RangeBox, exportMenu } from '@/features/command/kit/CmdParts';
import { CommandDesk, CmdHead, type CmdMe, CommandPhone } from '@/features/command/kit/CommandFrame';
import { ReasonModal, type ReasonAsk } from '@/features/command/kit/ReasonModal';
import { type CaseAction, caseDecide, caseNeedsReason, networkDecision, type Risk } from '@/features/command/logic/trust';
import { Card, Pill } from '@/features/portal/PortalParts';
import { BLUE, BODY, LINE, NAVY, TONES, type Tone, WHITE } from '@/features/portal/tokens';
import { Cell, type Column, DataTable, PageHead, Search, useChoice } from '@/features/school/kit/AdminKit';
import { toast } from '@/lib/toast';
import type { KpiData } from '@/mock/command-center/shared';
import type { HubCase, HubTeacher } from '@/mock/command-center/trust';

import { HubColumnsModal } from './TrustHubModals';
import { QueueMenuModal } from './TrustQueueModals';
import { RiskPill, type SendDecision, StatusPill, useReview } from './TrustParts';
import { Maple } from '@/constants/maple';

/** An application as the hub draws it; a live build's photos are addresses, and some applicants have none. */
export type HubRow = Omit<HubTeacher, 'avatar'> & { avatar?: number | string };

/** What the hub page draws: the tiles, the applications, the cases on each tab and the tab counts. */
export interface TrustHubDesign {
  hubStats: readonly KpiData[];
  hubTeachers: readonly HubRow[];
  hubCases: Readonly<Record<string, readonly HubCase[]>>;
  hubTabs: readonly string[];
  hubTabCounts: Readonly<Record<string, number>>;
}
type T = TrustHubDesign;

export interface TrustHubData {
  me: CmdMe;
  ranges: readonly string[];
  trust: TrustHubDesign;
}

/** What a live build knows about an application beyond its row. */
export interface HubDetail {
  /** When it was made (ISO). */
  at: string;
  /** Whether it was made on Maple, where a person checks the documents instead of the AI. */
  maple: boolean;
  /** How long after it was made the AI finished; null where the AI didn't review it. */
  aiMinutes: number | null;
  documents: readonly { title: string; file: string; stored: boolean }[];
  assignedTo: string;
  /** The audit trail, newest first, as sentences. */
  trail: readonly string[];
}

/** What a live build knows about a case beyond its row. */
export interface CaseDetail {
  /** When it was reported (ISO). */
  at: string;
  /** The School Network post a Reported Content case is. */
  postId: number | null;
  /** It is a School Network post nobody reported, waiting for a moderator to approve it. */
  waiting: boolean;
  trail: readonly string[];
}

/** A live build's controls: each goes to the API or saves what the hub says. */
export interface TrustHubLive {
  details: Readonly<Record<string, HubDetail>>;
  caseDetails: Readonly<Record<string, CaseDetail>>;
  decide: SendDecision<HubRow>;
  decideCase: (c: HubCase, action: CaseAction, note?: string) => Promise<{ error?: string; said?: string }>;
  assign: (ref: string) => Promise<string | undefined>;
  note: (ref: string, note: string) => Promise<string | undefined>;
  openDocument: (a: HubRow, index: number) => void;
  exportTab: (tab: string, apps: readonly HubRow[], cases: readonly HubCase[]) => void;
  refresh: () => void;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n: number) => String(n).padStart(2, '0');

/** A range's day ("Oct 1, 2026") as YYYY-MM-DD. */
function isoDay(label: string): string {
  const m = /^([A-Z][a-z]{2}) (\d{1,2}), (\d{4})$/.exec(label.trim());
  return m ? `${m[3]}-${pad(MONTHS.indexOf(m[1]) + 1)}-${pad(Number(m[2]))}` : '';
}

/** Whether something that happened at `at` (ISO) falls in the range ("Oct 1, 2026 – Oct 31, 2026"), by its Kampala day. */
export function inRange(at: string | undefined, range: string): boolean {
  const [from, to] = range.split(' – ').map(isoDay);
  if (!at || !from || !to) return true;
  const day = new Date(at).toLocaleDateString('en-CA', { timeZone: 'Africa/Kampala' });
  return day >= from && day <= to;
}

const PER_PAGE = 10;
const TEACHERS = 'Teacher Verification';
const TAB_TONE: Readonly<Record<string, Tone>> = { [TEACHERS]: 'blue', 'Subject Quality': 'red', 'Copyright & IP': 'red', 'Minor Safeguarding': 'red', 'Reported Content': 'red', Appeals: 'red' };
/** The statuses of an application still waiting for a decision. */
export const OPEN_TEACHER = ['ready', 'review', 'escalated', 'info'];
/** The statuses of a case nobody has left to decide. */
export const CLOSED_CASE = ['Resolved', 'Removed', 'Upheld', 'Overturned'];

/** A School Network post is published or removed through the network's moderation, and nothing else yet (audit A113). */
const decisionsFor = (tab: string, detail?: CaseDetail) =>
  (CASE_ACTIONS[tab] ?? [])
    .filter(([, action]) => detail?.postId == null || networkDecision(action))
    // Nobody reported a post that only waits for approval, so there is no report to dismiss: the same press approves it.
    .map(([label, action, tone]) => [action === 'dismiss' && detail?.waiting ? 'Approve Post' : label, action, tone] as const);

/** Each case tab's four decisions: label, action, tone. */
const CASE_ACTIONS: Readonly<Record<string, readonly [string, CaseAction, Tone][]>> = {
  'Subject Quality': [['Unpublish Subject', 'remove', 'red'], ['Ask Teacher to Fix', 'fix', 'orange'], ['Dismiss Flag', 'dismiss', 'grey'], ['Mark Resolved', 'resolve', 'green']],
  'Copyright & IP': [['Remove Content', 'remove', 'red'], ['Request Licence Proof', 'requestInfo', 'orange'], ['Escalate to Legal', 'escalate', 'grey'], ['Dismiss (Fair Use)', 'dismiss', 'green']],
  'Minor Safeguarding': [['Restrict Account', 'restrict', 'red'], ['Request Statement', 'requestInfo', 'orange'], ['Escalate to Safeguarding Lead', 'escalate', 'grey'], ['Close Case', 'resolve', 'green']],
  'Reported Content': [['Hide Content', 'remove', 'red'], ['Warn Account', 'fix', 'orange'], ['Escalate', 'escalate', 'grey'], ['Dismiss Report', 'dismiss', 'green']],
  Appeals: [['Uphold Decision', 'uphold', 'red'], ['Request More Info', 'requestInfo', 'orange'], ['Escalate', 'escalate', 'grey'], ['Overturn Decision', 'overturn', 'green']],
};

const CASE_TONE: Readonly<Record<HubCase['status'], Tone>> = {
  Open: 'orange',
  'Needs Review': 'orange',
  'Under Investigation': 'red',
  Resolved: 'green',
  Removed: 'red',
  Upheld: 'grey',
  Overturned: 'green',
};

const SORTS = ['Newest First', 'Oldest First', 'Highest Risk'];
const STATUS_OF: Readonly<Record<string, string>> = { Pending: 'ready', 'Needs Review': 'review', 'Under Investigation': 'escalated', Blocked: 'blocked' };
const RISK_ORDER: Readonly<Record<Risk, number>> = { High: 0, Medium: 1, Low: 2 };

function useHub(t: T, by: string, live?: TrustHubLive, range?: string) {
  const review = useReview<HubRow>(t.hubTeachers, by, live?.decide);
  const [tab, setTab] = useState(TEACHERS);
  const [query, setQuery] = useState('');
  const [status, setStatus, statuses] = useChoice(['All Status', 'Pending', 'Needs Review', 'Under Investigation', 'Blocked']);
  const [risk, setRisk, risks] = useChoice(['All Risk Levels', 'Low', 'Medium', 'High']);
  const [country, setCountry, countries] = useChoice(['All Countries', 'UG', 'KE', 'TZ', 'ZM']);
  const [sort, setSort] = useChoice(SORTS);
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState(t.hubTeachers[3]?.id ?? t.hubTeachers[0]?.id ?? '');
  const [localCases, setCases] = useState(t.hubCases);
  const cases = live ? t.hubCases : localCases;
  const [openCase, setOpenCase] = useState<string>('');
  const [caseAsk, setCaseAsk] = useState<ReasonAsk | null>(null);
  const [menuFor, setMenuFor] = useState<HubRow | null>(null);
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const [choosing, setChoosing] = useState(false);
  const when = live ? range : undefined;

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = review.apps.filter(
      (a) =>
        (status === 'All Status' || a.status === STATUS_OF[status]) &&
        (risk === 'All Risk Levels' || a.risk === risk) &&
        (country === 'All Countries' || a.flag === country) &&
        (!q || `${a.name} ${a.email} ${a.appId} ${a.subjects}`.toLowerCase().includes(q)) &&
        (!when || inRange(live?.details[a.id]?.at, when)),
    );
    if (sort === 'Oldest First') return [...list].reverse();
    if (sort === 'Highest Risk') return [...list].sort((x, y) => RISK_ORDER[x.risk] - RISK_ORDER[y.risk]);
    return list;
  }, [review.apps, query, status, risk, country, sort, when, live]);
  const pages = Math.max(1, Math.ceil(shown.length / PER_PAGE));
  const p = Math.min(page, pages);
  const rows = shown.slice((p - 1) * PER_PAGE, p * PER_PAGE);
  const open = review.apps.find((a) => a.id === openId) ?? review.apps[0];

  const decidedTeachers = t.hubTeachers.filter((a) => OPEN_TEACHER.includes(a.status)).length - review.apps.filter((a) => OPEN_TEACHER.includes(a.status)).length;
  const counts: Record<string, number> = live ? { ...t.hubTabCounts } : { [TEACHERS]: Math.max(0, t.hubTabCounts[TEACHERS] - decidedTeachers) };
  for (const [k, list] of Object.entries(live ? {} : cases)) {
    const closedNow = list.filter((x) => CLOSED_CASE.includes(x.status)).length - (t.hubCases[k] ?? []).filter((x) => CLOSED_CASE.includes(x.status)).length;
    counts[k] = Math.max(0, (t.hubTabCounts[k] ?? 0) - closedNow);
  }

  const caseList = (cases[tab] ?? []).filter((x) => !when || inRange(live?.caseDetails[x.id]?.at, when));
  const current = caseList.find((x) => x.id === openCase) ?? caseList[0];
  const applyCase = (c: HubCase, action: CaseAction, label: string, note?: string) => {
    const r = caseDecide(c, action, note);
    if (r.error) return toast(r.error);
    if (live) {
      void live.decideCase(c, action, note).then((s) => toast(s.error ?? s.said ?? `${c.id}: ${label}.`));
      return;
    }
    setCases((prev) => ({ ...prev, [tab]: (prev[tab] ?? []).map((x) => (x.id === c.id ? r.item : x)) }));
    toast(`${c.id}: ${label}. ${r.item.status === 'Under Investigation' ? 'The lead is paged now.' : 'The owner is notified.'}`);
  };
  const actCase = (c: HubCase, action: CaseAction, label: string) => {
    if (!caseNeedsReason(c, action)) return applyCase(c, action, label);
    setCaseAsk({ title: `${label}: ${c.id}`, body: `${c.title}. Explain the decision; the owner sees it and it goes in the audit log.`, confirm: label, tone: action === 'dismiss' || action === 'overturn' ? 'green' : 'red', onConfirm: (note) => applyCase(c, action, label, note) });
  };
  /** Closes the review in a live build: the next application shown opens in its place. */
  const closeReview = () => {
    const at = shown.findIndex((a) => a.id === open?.id);
    const next = shown[(at + 1) % Math.max(1, shown.length)];
    if (next) setOpenId(next.id);
  };
  const pickTab = (k: string) => {
    setTab(k);
    setPage(1);
    setOpenCase('');
  };

  return {
    ...review,
    live,
    tab,
    setTab: pickTab,
    query,
    setQuery,
    filters: { status, setStatus, statuses, risk, setRisk, risks, country, setCountry, countries, sort, setSort },
    page: p,
    setPage,
    pages,
    rows,
    shown,
    open,
    setOpenId,
    closeReview,
    counts,
    caseList,
    current,
    setOpenCase,
    actCase,
    caseAsk,
    setCaseAsk,
    menuFor,
    setMenuFor,
    hidden,
    setHidden,
    choosing,
    setChoosing,
  };
}
type H = ReturnType<typeof useHub>;

const RESULT_TEXT = { ok: Maple.successText, warn: Maple.warningText, fail: Maple.errorText } as const;

/** What the Documents tab says in a live build. */
function LiveDocuments({ h, a }: { h: H; a: HubRow }) {
  const detail = h.live?.details[a.id];
  if (!detail?.maple) return <Text style={styles.small}>Maple keeps the AI’s results for these documents, not the files themselves.</Text>;
  if (!detail.documents.length) return <Text style={styles.small}>No documents uploaded yet.</Text>;
  return (
    <View style={styles.history}>
      {detail.documents.map((d, i) => (
        <Pressable key={d.title} onPress={() => h.live?.openDocument(a, i)} accessibilityRole="link" accessibilityHint="Opens the document">
          <Text style={styles.small}>{`${d.title}: ${d.file}`}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** What the Activity tab says: the audit trail, then when it came in and when the AI finished. */
function activityLines(h: H, a: HubRow): readonly string[] {
  const applied = `Applied ${a.date}, ${a.time}.`;
  if (!h.live) return [...a.history.map((d) => `${d.action} by ${d.by}${d.note ? `: “${d.note}”` : ''}`), `${applied} AI review finished 3 minutes later.`];
  const detail = h.live.details[a.id];
  const minutes = detail?.aiMinutes;
  const ai = minutes === null || minutes === undefined ? 'The AI hasn’t reviewed it: a person checks the documents.' : `AI review finished ${minutes} ${minutes === 1 ? 'minute' : 'minutes'} later.`;
  return [...(detail?.trail ?? []), `${applied} ${ai}`];
}

function backgroundCheck(h: H, a: HubRow): string {
  const record = a.results.find((r) => r.label === 'Criminal Record Check')?.text;
  if (h.live && record === undefined) return 'No background check has been run: a person checks applications made on Maple.';
  return `${record ?? ''}. Sanctions and watchlists: ${a.results.find((r) => r.label === 'Sanctions & Watchlists')?.text}.`;
}

/** The review panel for one teacher application: AI results, the AI summary and four decisions. */
function TeacherReview({ h, phone = false, onClose }: { h: H; phone?: boolean; onClose?: () => void }) {
  const a = h.open;
  const [tab, setTab] = useState('AI Analysis');
  const final = a.status === 'approved' || a.status === 'rejected' || a.status === 'blocked';
  const view = (label: string, text: string) => (h.live ? toast(`${label}: ${text}. Maple keeps the AI’s finding, not the source record.`) : toast(`${label}: opening the source record and the AI's evidence.`));
  return (
    <Card style={styles.side}>
      <View style={styles.sideHead}>
        <Text style={styles.sideTitle}>Teacher Application Review</Text>
        {onClose ? (
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close review" hitSlop={8}>
            <Icon name="close" size={20} color={NAVY} />
          </Pressable>
        ) : null}
      </View>
      <View style={styles.who}>
        {a.avatar !== undefined ? <PhotoDot source={a.avatar} size={phone ? 58 : 66} /> : <Initials name={a.name} size={phone ? 58 : 66} />}
        <View style={styles.flex}>
          <View style={styles.whoTop}>
            <Text style={styles.whoName}>{a.name}</Text>
            <RiskPill risk={a.risk} suffix=" Risk" size={11} />
            <StatusPill status={a.status} hub size={11} />
          </View>
          <Text style={styles.small}>{a.email}</Text>
          <View style={styles.whoWhere}>
            <Flag code={a.flag} size={13} />
            <Text style={styles.tiny} numberOfLines={1}>
              {a.city}
            </Text>
            <Text style={[styles.tiny, styles.pushRight]} numberOfLines={2}>{`App ID: ${a.appId}`}</Text>
          </View>
        </View>
      </View>
      <CountTabs tabs={['AI Analysis', 'Documents', 'Background Check', 'Activity'].map((label) => ({ label }))} active={tab} onChange={setTab} size={12} dense style={styles.noWrap} />
      {tab === 'AI Analysis' ? (
        <>
          <View style={styles.resultsHead}>
            <Text style={styles.section}>AI Verification Results</Text>
            <View style={styles.overall}>
              <Text style={styles.small}>Overall Risk:</Text>
              <RiskPill risk={a.risk} size={11.5} />
            </View>
          </View>
          <View style={styles.results}>
            {a.results.map((r) => (
              <View key={r.label} style={styles.result}>
                <View style={[styles.resultIcon, { backgroundColor: TONES[r.state === 'ok' ? 'blue' : r.state === 'warn' ? 'orange' : 'red'].soft }]}>
                  <Icon name="shield" size={13} color={TONES[r.state === 'ok' ? 'blue' : r.state === 'warn' ? 'orange' : 'red'].solid} />
                </View>
                <Text style={styles.resultLabel}>{r.label}</Text>
                <CheckDot state={r.state} size={14} />
                <Text style={[styles.resultText, { color: r.state === 'ok' ? NAVY : RESULT_TEXT[r.state] }]} numberOfLines={2}>
                  {r.text}
                </Text>
                {r.view ? <OutlineBtn label="View" small spoken={`View ${r.label}`} onPress={() => view(r.label, r.text)} /> : null}
              </View>
            ))}
          </View>
          <View style={styles.summary}>
            <View style={styles.summaryHead}>
              <Icon name="sparkle" size={15} color={BLUE} />
              <Text style={styles.summaryTitle}>AI Summary</Text>
            </View>
            <Text style={styles.summaryBody}>{a.aiSummary}</Text>
          </View>
        </>
      ) : null}
      {tab === 'Documents' ? h.live ? <LiveDocuments h={h} a={a} /> : <Text style={styles.small}>National ID, degree certificate, teaching licence and police clearance. Open each in the secure viewer; downloads are watermarked.</Text> : null}
      {tab === 'Background Check' ? <Text style={styles.small}>{backgroundCheck(h, a)}</Text> : null}
      {tab === 'Activity' ? (
        <View style={styles.history}>
          {activityLines(h, a).map((line, i) => (
            <Text key={i} style={styles.small}>
              {line}
            </Text>
          ))}
        </View>
      ) : null}
      <Text style={styles.section}>Review Decision</Text>
      {final ? (
        <Text style={styles.decided}>{`Decided: ${a.status}. The record is locked; a change needs an appeal.`}</Text>
      ) : (
        <View style={styles.decisions}>
          <DecisionBtn label="Block Application" icon="close" tone="red" onPress={() => h.act(a, 'block')} />
          <DecisionBtn label="Request More Info" icon="info" tone="orange" onPress={() => h.act(a, 'requestInfo')} />
          <DecisionBtn label="Escalate to Safeguarding Team" icon="person" tone="blue" onPress={() => h.act(a, 'escalate')} />
          <DecisionBtn label="Approve Application" icon="check" tone="green" solid onPress={() => h.act(a, 'approve')} />
        </View>
      )}
    </Card>
  );
}

function DecisionBtn({ label, icon, tone, onPress, solid = false }: { label: string; icon: 'close' | 'info' | 'person' | 'check' | 'alert'; tone: Tone; onPress: () => void; solid?: boolean }) {
  const t = TONES[tone];
  return (
    <Pressable style={({ hovered }) => [styles.decision, { borderColor: tone === 'blue' ? LINE : t.solid, backgroundColor: solid ? t.solid : tone === 'blue' ? WHITE : t.soft }, hovered && styles.hover]} onPress={onPress} accessibilityRole="button" accessibilityLabel={label}>
      <Icon name={icon} size={16} color={solid ? WHITE : tone === 'blue' ? BLUE : t.text} />
      <Text style={[styles.decisionText, { color: solid ? WHITE : tone === 'blue' ? NAVY : t.text }]} numberOfLines={2}>
        {label}
      </Text>
    </Pressable>
  );
}

/** The review panel for a case on one of the other tabs. */
function CaseReview({ h }: { h: H }) {
  const c = h.current;
  if (!c) return null;
  const closed = CLOSED_CASE.includes(c.status);
  const trail = h.live?.caseDetails[c.id]?.trail ?? [];
  return (
    <Card style={styles.side}>
      <Text style={styles.sideTitle}>{`${h.tab} Review`}</Text>
      <Text style={styles.whoName}>{c.title}</Text>
      <View style={styles.whoTop}>
        <RiskPill risk={c.risk} suffix=" Risk" size={11} />
        <Pill label={c.status} tone={CASE_TONE[c.status]} size={11} />
      </View>
      <View style={styles.whoWhere}>
        <Flag code={c.flag} size={13} />
        <Text style={styles.small}>{`${c.owner}  •  ${c.id}  •  ${c.reported}`}</Text>
      </View>
      <Text style={styles.section}>Signal</Text>
      <Text style={styles.body}>{c.signal}</Text>
      <View style={styles.summary}>
        <View style={styles.summaryHead}>
          <Icon name="sparkle" size={15} color={BLUE} />
          <Text style={styles.summaryTitle}>AI Summary</Text>
        </View>
        <Text style={styles.summaryBody}>{c.ai}</Text>
      </View>
      <Text style={styles.section}>Review Decision</Text>
      {closed ? (
        <Text style={styles.decided}>{`Closed: ${c.status}${c.note ? ` — “${c.note}”` : ''}.`}</Text>
      ) : (
        <View style={styles.decisions}>
          {decisionsFor(h.tab, h.live?.caseDetails[c.id]).map(([label, action, tone], i) => (
            <DecisionBtn key={label} label={label} icon={i === 0 ? 'close' : i === 1 ? 'info' : i === 2 ? 'person' : 'check'} tone={tone === 'grey' ? 'blue' : tone} solid={i === 3} onPress={() => h.actCase(c, action, label)} />
          ))}
        </View>
      )}
      {trail.length ? (
        <View style={styles.history}>
          {trail.map((line, i) => (
            <Text key={i} style={styles.small}>
              {line}
            </Text>
          ))}
        </View>
      ) : null}
    </Card>
  );
}

function teacherCols(h: H): readonly Column<HubRow>[] {
  const cols: Column<HubRow>[] = [
    // A live hub numbers the rows it shows; its places in the whole list run past what the column holds.
    { label: '#', width: 24, render: (a, i) => <Cell small>{h.live ? (h.page - 1) * PER_PAGE + i + 1 : a.n}</Cell> },
    { label: 'Teacher', flex: 2, render: (a) => <PersonCell avatar={a.avatar} name={a.name} sub={a.email} size={32} /> },
    {
      label: 'Country',
      width: 48,
      render: (a) => (
        <View style={styles.country}>
          <Flag code={a.flag} size={14} />
          <Cell small>{a.flag}</Cell>
        </View>
      ),
    },
    { label: 'Qualification', flex: 0.9, render: (a) => <Cell small>{a.qualification}</Cell> },
    { label: 'Subjects', flex: 0.9, render: (a) => <Cell small lines={2}>{a.subjects}</Cell> },
    { label: 'AI Risk', width: 82, render: (a) => <RiskPill risk={a.risk} size={11} /> },
    {
      label: 'Checks',
      width: 60,
      render: (a) => (
        <View style={styles.dots}>
          {a.checks.map((k) => (
            <CheckDot key={k.label} state={k.state} size={15} />
          ))}
        </View>
      ),
    },
    {
      label: 'Application Date',
      width: 86,
      render: (a) => (
        <View>
          <Cell small>{a.date}</Cell>
          <Cell small>{a.time}</Cell>
        </View>
      ),
    },
    { label: 'Status', width: 104, render: (a) => <StatusPill status={a.status} hub size={11} /> },
    {
      label: 'Actions',
      width: 80,
      render: (a) => (
        <View style={styles.actions}>
          <PrimaryBtn label="Review" spoken={`Review ${a.name}`} onPress={() => h.setOpenId(a.id)} style={styles.reviewBtn} />
          <OutlineBtn icon="more" small spoken={`More for ${a.name}`} onPress={() => (h.live ? h.setMenuFor(a) : toast(`More for ${a.name}: assign, add internal note, view audit trail.`))} />
        </View>
      ),
    },
  ];
  return cols.filter((c) => !h.hidden.has(c.label));
}

function caseCols(h: H): readonly Column<HubCase>[] {
  return [
    { label: '#', width: 24, render: (c) => <Cell small>{c.n}</Cell> },
    {
      label: 'Case',
      flex: 1.8,
      render: (c) => (
        <View>
          <Cell small strong>
            {c.title}
          </Cell>
          <Cell small>{c.id}</Cell>
        </View>
      ),
    },
    {
      label: 'Owner',
      flex: 1,
      render: (c) => (
        <View style={styles.country}>
          <Flag code={c.flag} size={14} />
          <Cell small>{c.owner}</Cell>
        </View>
      ),
    },
    { label: 'Signal', flex: 1.6, render: (c) => <Cell small lines={2}>{c.signal}</Cell> },
    { label: 'AI Risk', width: 82, render: (c) => <RiskPill risk={c.risk} size={11} /> },
    { label: 'Reported', width: 92, render: (c) => <Cell small>{c.reported}</Cell> },
    { label: 'Status', width: 124, render: (c) => <Pill label={c.status} tone={CASE_TONE[c.status]} size={11} /> },
    { label: 'Actions', width: 80, render: (c) => <PrimaryBtn label="Review" spoken={`Review ${c.id}`} onPress={() => h.setOpenCase(c.id)} style={styles.reviewBtn} /> },
  ];
}

function Filters({ h }: { h: H }) {
  const f = h.filters;
  return (
    <View style={styles.filtersRow}>
      <Search placeholder="Search by name, email, ID, or application number..." value={h.query} onChange={h.setQuery} style={styles.flex} />
      <CmdSelect value={f.status} options={f.statuses} onChange={f.setStatus} width={128} label="Status" />
      <CmdSelect value={f.risk} options={f.risks} onChange={f.setRisk} width={128} label="Risk" />
      <CmdSelect value={f.country} options={f.countries} onChange={f.setCountry} width={128} label="Country" />
      <CmdSelect value={f.sort} options={SORTS} onChange={f.setSort} width={120} label="Sort" />
      <OutlineBtn label="Columns" icon="columns" small onPress={() => (h.live ? h.setChoosing(true) : toast('Choose columns: email, qualification, subjects, risk, checks, dates.'))} />
    </View>
  );
}

/** A live build's dialogs: an application's menu and the Columns chooser. */
function HubDialogs({ h }: { h: H }) {
  if (!h.live) return null;
  const live = h.live;
  const app = h.menuFor;
  const detail = app ? live.details[app.id] : undefined;
  return (
    <>
      <QueueMenuModal
        app={app}
        assignedTo={detail?.assignedTo ?? ''}
        trail={detail?.trail ?? []}
        onAssign={(x) => live.assign(x.id)}
        onNote={(x, note) => live.note(x.id, note)}
        onClose={() => h.setMenuFor(null)}
      />
      <HubColumnsModal open={h.choosing} hidden={h.hidden} onApply={h.setHidden} onClose={() => h.setChoosing(false)} />
    </>
  );
}

/** Maple Command › Trust & Safety on the desktop reference. */
export function TrustHubDesk({ c, live }: { c: TrustHubData; live?: TrustHubLive }) {
  const t = c.trust;
  const [range, setRange] = useState(c.ranges[0]);
  const h = useHub(t, c.me.name, live, range);
  const teachers = h.tab === TEACHERS;
  return (
    <CommandDesk me={c.me} search="Search teachers, schools, students, incidents, or reference IDs..." active="Trust & Safety">
      <CmdHead
        title="Trust & Safety"
        subtitle="Ensure a safe, high-quality learning environment through AI-assisted review and human oversight."
        right={
          <>
            <RangeBox value={range} options={c.ranges} onChange={setRange} width={252} />
            <PrimaryBtn label="Export" chevron onPress={() => (live ? live.exportTab(h.tab, h.shown, h.caseList) : exportMenu('Trust & Safety cases'))} />
            <OutlineBtn icon="sync" spoken="Refresh" onPress={() => (live ? live.refresh() : toast('Queues refreshed.'))} />
          </>
        }
      />
      <View style={styles.kpis}>
        {t.hubStats.map((k) => (
          <CmdStat key={k.label} k={k} style={styles.flex} />
        ))}
      </View>
      <View style={styles.row}>
        <Card style={[styles.tableCard, styles.flex]}>
          <CountTabs tabs={t.hubTabs.map((label) => ({ label, count: h.counts[label], tone: TAB_TONE[label] }))} active={h.tab} onChange={h.setTab} size={13} dense style={styles.noWrap} />
          {teachers ? <Filters h={h} /> : null}
          {teachers ? (
            <>
              <DataTable columns={teacherCols(h)} rows={h.rows} rowKey={(a) => a.id} check compact onRowPress={(a) => h.setOpenId(a.id)} activeKey={h.open.id} />
              <PageStrip label={`Showing ${h.shown.length ? (h.page - 1) * PER_PAGE + 1 : 0}–${Math.min(h.page * PER_PAGE, h.shown.length)} of ${h.shown.length} applications`} page={h.page} pages={h.pages} onPage={h.setPage} />
            </>
          ) : (
            <DataTable columns={caseCols(h)} rows={h.caseList} rowKey={(x) => x.id} compact onRowPress={(x) => h.setOpenCase(x.id)} activeKey={h.current?.id} />
          )}
        </Card>
        <View style={styles.sideCol}>{teachers ? <TeacherReview h={h} onClose={() => (live ? h.closeReview() : toast('The panel stays open on desktop; pick another row to switch.'))} /> : <CaseReview h={h} />}</View>
      </View>
      <ReasonModal ask={h.ask} onClose={() => h.setAsk(null)} />
      <ReasonModal ask={h.caseAsk} onClose={() => h.setCaseAsk(null)} />
      <HubDialogs h={h} />
    </CommandDesk>
  );
}

/** The phone version: the six counts, the case tabs, a list and a full-screen review. */
export function TrustHubPhone({ c, live }: { c: TrustHubData; live?: TrustHubLive }) {
  const t = c.trust;
  const h = useHub(t, c.me.name, live);
  const [view, setView] = useState<'list' | 'review'>('list');
  const teachers = h.tab === TEACHERS;
  if (view === 'review') {
    return (
      <CommandPhone key="review" me={c.me}>
        <PageHead title={teachers ? 'Application Review' : 'Case Review'} subtitle="The AI's read, then your decision." phone onBack={() => setView('list')} />
        {teachers ? <TeacherReview h={h} phone /> : <CaseReview h={h} />}
        <ReasonModal ask={h.ask} onClose={() => h.setAsk(null)} />
        <ReasonModal ask={h.caseAsk} onClose={() => h.setCaseAsk(null)} />
      </CommandPhone>
    );
  }
  return (
    <CommandPhone key="list" me={c.me}>
      <PageHead title="Trust & Safety" subtitle="AI-assisted review with human oversight." phone />
      <KpiGrid items={t.hubStats} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <CountTabs tabs={t.hubTabs.map((label) => ({ label, count: h.counts[label], tone: TAB_TONE[label] }))} active={h.tab} onChange={h.setTab} size={13} style={styles.noWrap} />
      </ScrollView>
      {teachers ? <Search placeholder="Search name, email or ID" value={h.query} onChange={h.setQuery} /> : null}
      {teachers
        ? h.rows.map((a) => (
            <Pressable
              key={a.id}
              style={styles.card}
              onPress={() => {
                h.setOpenId(a.id);
                setView('review');
              }}
              accessibilityRole="button"
              accessibilityHint="Review">
              <View style={styles.cardTop}>
                <PersonCell avatar={a.avatar} name={a.name} sub={`${a.qualification} • ${a.subjects.replace('\n', ', ')}`} flag={a.flag} size={42} />
              </View>
              <View style={styles.cardFoot}>
                <RiskPill risk={a.risk} />
                <StatusPill status={a.status} hub />
                <Text style={[styles.small, styles.pushRight]}>{a.date}</Text>
              </View>
            </Pressable>
          ))
        : h.caseList.map((x) => (
            <Pressable
              key={x.id}
              style={styles.card}
              onPress={() => {
                h.setOpenCase(x.id);
                setView('review');
              }}
              accessibilityRole="button"
              accessibilityHint="Review">
              <Text style={styles.whoName}>{x.title}</Text>
              <Text style={styles.small}>{`${x.owner} • ${x.signal}`}</Text>
              <View style={styles.cardFoot}>
                <RiskPill risk={x.risk} />
                <Pill label={x.status} tone={CASE_TONE[x.status]} size={12} />
              </View>
            </Pressable>
          ))}
      {teachers ? <PageStrip label={`${h.shown.length} applications`} page={h.page} pages={h.pages} onPage={h.setPage} /> : null}
    </CommandPhone>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 14 },
  kpis: { flexDirection: 'row', gap: 12 },
  small: { fontSize: 11.5, color: BODY },
  tiny: { fontSize: 11, color: BODY },
  body: { fontSize: 13, color: NAVY },
  pushRight: { marginLeft: 'auto' },
  noWrap: { flexWrap: 'nowrap' },
  hover: { opacity: 0.9 },
  tableCard: { padding: 12, gap: 10 },
  filtersRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  country: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  dots: { flexDirection: 'row', gap: 4 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  reviewBtn: { height: 30, paddingHorizontal: 10, borderRadius: 7 },
  sideCol: { width: 360 },
  side: { padding: 12, gap: 10 },
  sideHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sideTitle: { fontSize: 15.5, fontWeight: '800', color: NAVY },
  who: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  whoTop: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  whoName: { fontSize: 16, fontWeight: '800', color: NAVY },
  whoWhere: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 3 },
  section: { marginTop: 2, fontSize: 14.5, fontWeight: '800', color: NAVY },
  resultsHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  overall: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  results: { borderRadius: 10, borderWidth: 1, borderColor: LINE, paddingHorizontal: 10, paddingVertical: 4 },
  result: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 30 },
  resultIcon: { width: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  resultLabel: { width: 132, fontSize: 11, color: NAVY },
  resultText: { flex: 1, minWidth: 0, fontSize: 11 },
  summary: { gap: 4, padding: 10, borderRadius: 10, backgroundColor: Maple.blueSoft },
  summaryHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  summaryTitle: { fontSize: 13, fontWeight: '700', color: NAVY },
  summaryBody: { fontSize: 12, lineHeight: 17, color: BODY },
  history: { gap: 6 },
  decided: { padding: 10, borderRadius: 10, backgroundColor: Maple.blueSoft, fontSize: 12.5, color: NAVY },
  decisions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  decision: { width: '48.5%', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 44, paddingHorizontal: 8, borderRadius: 9, borderWidth: 1 },
  decisionText: { flexShrink: 1, fontSize: 12, fontWeight: '600', textAlign: 'center' },
  card: { gap: 8, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: LINE, backgroundColor: WHITE },
  cardTop: { flexDirection: 'row', alignItems: 'center' },
  cardFoot: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
