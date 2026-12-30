import { Image } from '@/components/picture';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Btn, Card, CardHead, IconTile, Pill, UnderTabs } from '@/features/portal/PortalParts';
import { BLUE, BODY, LINE, NAVY, TONES, type Tone, WHITE } from '@/features/portal/tokens';
import { toast } from '@/lib/toast';
import type { MockData } from '@/mock';
import type { MarkRow, MarkStatus } from '@/mock/school-admin';
import type { AdminMe } from '@/lib/school/admin-me';

import { AdminDesk, AdminPhone, BigButton, Cell, type Column, DataTable, ListCard, ListRow, MenuRow, MiniBtn, PageHead, Pager, Search, SelectBox, type Stat, StatRow, StatusCell, Steps, useChoice, useSelection } from '../kit/AdminKit';
import { Maple } from '@/constants/maple';
import { Palette } from '@/constants/palette';

type Sample = MockData['schoolAdmin']['reportCards'];
/** The page's figures; real builds have no sample preview. */
type RC = Omit<Sample, 'preview' | 'grades' | 'classes' | 'subjects' | 'tabs'> & {
  grades: readonly string[];
  classes: readonly string[];
  subjects: readonly string[];
  tabs: readonly string[];
  preview?: Sample['preview'];
};
/** What the page draws from: the design's sample, or LiveSchoolReportCards' adapters on the API. */
export interface Admin {
  me: AdminMe;
  years: readonly string[];
  terms: readonly string[];
  reportCards: RC;
}

/** A picture on the card: the sample's, a link the API gave, or none yet. */
type Picture = Sample['preview']['seal'] | { uri: string } | undefined;
interface Signed {
  name: string;
  date: string;
  sig: Picture;
}

/** The report card as the preview draws it. */
export interface CardView {
  school: string;
  title: string;
  year: string;
  info: readonly (readonly [string, string])[];
  rows: readonly (readonly [string, string, string, string])[];
  average: readonly [string, string];
  position: string;
  comment: string;
  teacher: Signed;
  head: Signed;
  seal: Picture;
  qr: Picture;
  verification: string;
}

type Choice = readonly [string, (value: string) => void, readonly string[]];

/** Real builds: the page's figures, choices and controls from the Go API (LiveSchoolReportCards). */
export interface ReportCardsLive {
  choices: { year: Choice; term: Choice; grade: Choice; cls: Choice; subject: Choice };
  stats: { students: number; subjects: number; submitted: number; pending: number; review: number; published: number; signed: number };
  /** "Term 3, 2026" */
  term: string;
  /** The signed steps, by the design's titles. */
  done: readonly string[];
  published: boolean;
  /** The picked learner's card, once it has loaded. */
  card: CardView | null;
  /** The picked row's number. */
  picked: readonly [string, (row: string) => void];
  signOff: (title: string) => void;
  publish: () => void;
  importCsv: () => void;
  exportCsv: () => void;
  openMark: (row: MarkRow) => void;
  downloadPdf: () => void;
  allActivity: () => void;
}

const LEAF = require('@/assets/images/maple-leaf.png') as number;
const NAVY_DARK = Maple.navy;
const GOLD = Maple.warning;
const STATUS_TONE: Readonly<Record<MarkStatus, Tone>> = { Submitted: 'green', 'Needs Review': 'red', Pending: 'orange' };
const PASS = 50;
const PAGE_SIZE = 8;
const APPROVALS = ['Class Teacher Approval', 'Head Teacher Approval'];

/** A row's key on the table, and which learner is picked: its number, as not every learner has an admission number yet. */
const rowId = (m: MarkRow) => String(m.n);
const below = (m: MarkRow) => m.marks !== null && m.marks < PASS;
const markText = (m: MarkRow) => (m.marks === null ? '—' : String(m.marks));
/** The phone names a term with its year ("Term 1, 2026"), as the design's phone picker does. */
const withYear = ([term, setTerm, terms]: Choice, year: string): Choice => {
  const tail = year ? `, ${year}` : '';
  return [`${term}${tail}`, (v) => setTerm(tail && v.endsWith(tail) ? v.slice(0, -tail.length) : v), terms.map((t) => `${t}${tail}`)];
};
const pct = (n: number, of: number) => `${of ? Math.round((n / of) * 100) : 0}%`;

/** The term's workflow: which approvals are done and whether reports went out. */
function useWorkflow(rc: RC, live?: ReportCardsLive) {
  const [sampleDone, setDone] = useState<readonly string[]>([]);
  const [samplePublished, setPublished] = useState(false);
  const [samplePicked, setSamplePicked] = useState(rc.marks[0] ? rowId(rc.marks[0]) : '');
  const done = live ? live.done : sampleDone;
  const approve = (title: string) => {
    if (live) return live.signOff(title);
    setDone((prev) => (prev.includes(title) ? prev : [...prev, title]));
    toast(`${title} signed off.`);
  };
  const ready = rc.moderation.every((m) => done.includes(m.title));
  const publish = () => {
    if (live) return live.publish();
    if (!ready) return toast('Finish moderation, class teacher and head teacher approval first.');
    setPublished(true);
    toast('42 report cards published. Parents are notified and each card is signed into the Maple Learning Passport.');
  };
  const published = live ? live.published : samplePublished;
  const [picked, setPicked] = live ? live.picked : [samplePicked, setSamplePicked];
  const step = published ? 3 : ready ? 3 : done.length ? Math.min(2, done.length) : 0;
  const finished = [0, 1, 2, 3].filter((i) => i < step || (published && i === 3));
  /** Moderation can be completed only once no mark is missing. */
  const marksIn = !live || live.stats.pending === 0;
  return { done, marksIn, approve, ready, publish, published, step, finished, picked, setPicked };
}

/** The sample's card for a learner on the marks table. */
export function sampleCard(p: Sample['preview'], student: MarkRow): CardView {
  return {
    school: p.school,
    title: p.title,
    year: p.year,
    info: [
      ['Student Name:', student.name],
      ['Admission No:', student.adm],
      ['Class:', 'Primary 4A'],
      ['Term:', 'Term 1, 2026'],
    ],
    rows: p.rows.map((r) => (r[0] === 'Mathematics' ? [r[0], markText(student), student.grade, r[3]] : r)),
    average: p.average,
    position: p.position,
    comment: p.comment.replace('Daniel', student.name.split(' ')[0]),
    teacher: p.teacher,
    head: p.head,
    seal: p.seal,
    qr: p.qr,
    verification: p.verification.replace('001', student.adm.slice(-3)),
  };
}

/** A picture on the card, or its space when there is none yet. */
function Pic({ source, style }: { source: Picture; style: object }) {
  return source ? <Image decorative source={source} style={style} contentFit="contain" /> : <View style={style} />;
}

/** The official term report card, as parents receive it. */
export function ReportCard({ card }: { card: CardView }) {
  return (
    <View style={styles.rc}>
      <View style={styles.rcInner}>
        <Image decorative source={LEAF} style={styles.rcLeaf} contentFit="contain" />
        <Text style={styles.rcSchool}>{card.school}</Text>
        <Text style={styles.rcTitle}>{card.title}</Text>
        <Text style={styles.rcYear}>{card.year}</Text>
        <View style={styles.rcInfo}>
          {card.info.map(([k, v]) => (
            <View key={k} style={styles.rcInfoRow}>
              <Text style={styles.rcKey}>{k}</Text>
              <Text style={styles.rcVal}>{v}</Text>
            </View>
          ))}
        </View>
        <View style={styles.rcTable}>
          <View style={[styles.rcRow, styles.rcHead]}>
            <Text style={[styles.rcHeadText, styles.rcSubj]}>SUBJECT</Text>
            <Text style={[styles.rcHeadText, styles.rcNum]}>MARK (%)</Text>
            <Text style={[styles.rcHeadText, styles.rcNum]}>GRADE</Text>
            <Text style={[styles.rcHeadText, styles.rcComment]}>COMMENT</Text>
          </View>
          {card.rows.map((r) => (
            <View key={r[0]} style={styles.rcRow}>
              <Text style={[styles.rcCell, styles.rcSubj]}>
                {r[0]}
              </Text>
              <Text style={[styles.rcCell, styles.rcNum]}>{r[1]}</Text>
              <Text style={[styles.rcCell, styles.rcNum]}>{r[2]}</Text>
              <Text style={[styles.rcCell, styles.rcComment]}>
                {r[3]}
              </Text>
            </View>
          ))}
          <View style={[styles.rcRow, styles.rcHead]}>
            <Text style={[styles.rcHeadText, styles.rcSubj]}>Overall Average</Text>
            <Text style={[styles.rcHeadText, styles.rcNum]}>{card.average[0]}</Text>
            <Text style={[styles.rcHeadText, styles.rcNum]}>{card.average[1]}</Text>
            <View style={styles.rcComment} />
          </View>
          <View style={styles.rcRow}>
            <Text style={[styles.rcCellStrong, styles.flex]}>Position in Class</Text>
            <Text style={styles.rcCellStrong}>{card.position}</Text>
          </View>
        </View>
        <View style={styles.rcCommentBox}>
          <Text style={styles.rcCellStrong}>{"Class Teacher's Comment"}</Text>
          <Text style={styles.rcCell}>{card.comment}</Text>
        </View>
        <View style={styles.rcSigs}>
          {(
            [
              ['Class Teacher', card.teacher],
              ['Head Teacher', card.head],
            ] as const
          ).map(([label, who]) => (
            <View key={label} style={styles.rcSig}>
              <Text style={styles.rcCell}>{label}</Text>
              <Pic source={who.sig} style={styles.rcSigImg} />
              <Text style={styles.rcCellStrong}>{who.name}</Text>
              <Text style={styles.rcCell}>{`Date: ${who.date}`}</Text>
            </View>
          ))}
        </View>
        <View style={styles.rcFoot}>
          <Pic source={card.seal} style={styles.rcSeal} />
          <View style={styles.flex}>
            <Text style={styles.rcFootTitle}>Maple Learning Passport</Text>
            <Text style={styles.rcCell}>This report card is digitally signed and verifiable on the Maple Learning Passport.</Text>
            <Text style={styles.rcCell}>{`Verification ID: ${card.verification}`}</Text>
          </View>
          <Pic source={card.qr} style={styles.rcQr} />
        </View>
      </View>
    </View>
  );
}

/** Subject moderation, class teacher and head teacher sign-off. */
function Moderation({ rc, w }: { rc: RC; w: ReturnType<typeof useWorkflow> }) {
  return (
    <Card style={styles.sideCard}>
      <CardHead title="Moderation & Approval" />
      {rc.moderation.map((m, i) => {
        const done = w.done.includes(m.title);
        const can = i === 0 ? w.marksIn : w.done.includes(rc.moderation[i - 1].title);
        return (
          <View key={m.title} style={[styles.flowRow, i > 0 && styles.line]}>
            <IconTile icon={done ? 'check' : m.icon} tone={done ? 'green' : m.iconTone} solid size={36} radius={18} />
            <View style={styles.flex}>
              <Text style={styles.flowTitle}>{m.title}</Text>
              <Text style={styles.flowBody}>{m.body}</Text>
            </View>
            {done ? (
              <Pill label="Approved" tone="green" size={13} />
            ) : can ? (
              <Pressable onPress={() => w.approve(m.title)} accessibilityRole="button" accessibilityLabel={`Approve: ${m.title}`}>
                <Pill label={i === 0 ? 'Complete' : 'Approve'} tone="blue" size={13} />
              </Pressable>
            ) : (
              <Pill label={m.status} tone={m.tone} size={13} />
            )}
          </View>
        );
      })}
    </Card>
  );
}

/** Generate the PDFs, sign them into the Learning Passport and tell parents. */
function Publish({ rc, w, live }: { rc: RC; w: ReturnType<typeof useWorkflow>; live?: ReportCardsLive }) {
  const done = live ? `${live.stats.published} Report Cards Published` : 'Published to 42 Parents';
  return (
    <Card style={styles.sideCard}>
      <CardHead title="Publish Report Cards" />
      {rc.publish.map((p, i) => (
        <View key={p.title} style={[styles.flowRow, i > 0 && styles.line]}>
          <IconTile icon={p.icon} tone="blue" size={36} radius={9} />
          <View style={styles.flex}>
            <Text style={styles.flowTitle}>{p.title}</Text>
            <Text style={styles.flowBody}>{p.body}</Text>
          </View>
          {w.published ? <Icon name="check" size={20} color={Maple.successText} /> : null}
        </View>
      ))}
      <Btn label={w.published ? done : 'Publish Report Cards'} onPress={w.publish} height={50} style={w.ready || w.published ? undefined : styles.dim} />
    </Card>
  );
}

function useStats(rc: RC, published: boolean, live?: ReportCardsLive): readonly Stat[] {
  if (live) {
    const s = live.stats;
    return [
      { value: String(s.students), label: 'Students', sub: '100% roster', subTone: 'green', icon: 'people', tone: 'green' },
      { value: String(s.subjects), label: 'Subjects', sub: 'All subjects', icon: 'book', tone: 'purple' },
      { value: String(s.submitted), label: 'Submitted', sub: `${pct(s.submitted, s.students)} complete`, subTone: 'blue', icon: 'doc', tone: 'blue' },
      { value: String(s.pending), label: 'Pending', sub: `${pct(s.pending, s.students)} complete`, subTone: 'orange', icon: 'clock', tone: 'orange' },
      { value: String(s.review), label: 'Needs Review', sub: `${pct(s.review, s.students)} of marks`, subTone: 'red', icon: 'person', tone: 'red' },
      { value: String(s.published), label: 'Published', sub: s.published ? 'Sent to parents' : 'Not yet published', icon: 'clock', tone: 'blue' },
    ];
  }
  return [
    { value: '42', label: 'Students', sub: '100% roster', subTone: 'green', icon: 'people', tone: 'green' },
    { value: '6', label: 'Subjects', sub: 'All subjects', icon: 'book', tone: 'purple' },
    { value: '28', label: 'Submitted', sub: '67% complete', subTone: 'blue', icon: 'doc', tone: 'blue' },
    { value: '10', label: 'Pending', sub: '24% complete', subTone: 'orange', icon: 'clock', tone: 'orange' },
    { value: '3', label: 'Needs Review', sub: '7% of marks', subTone: 'red', icon: 'person', tone: 'red' },
    { value: published ? '42' : '0', label: 'Published', sub: published ? 'Sent to parents' : 'Not yet published', icon: 'clock', tone: 'blue' },
  ];
}

/** The picked learner's card: the sample's, or the API's once it has loaded. */
function useCard(rc: RC, student: MarkRow | undefined, live?: ReportCardsLive): CardView | null {
  if (live) return live.card;
  return student && rc.preview ? sampleCard(rc.preview, student) : null;
}

/** Term Examinations, Moderation & Report Card Publisher on the desktop reference. */
export function ReportCardsDesk({ a, live }: { a: Admin; live?: ReportCardsLive }) {
  const rc = a.reportCards;
  const w = useWorkflow(rc, live);
  const sampleYear = useChoice(a.years);
  const sampleTerm = useChoice(a.terms);
  const sampleGrade = useChoice(rc.grades);
  const sampleCls = useChoice(rc.classes);
  const sampleSubject = useChoice(rc.subjects);
  const [year, setYear, years] = live?.choices.year ?? sampleYear;
  const [term, setTerm, terms] = live?.choices.term ?? sampleTerm;
  const [grade, setGrade, grades] = live?.choices.grade ?? sampleGrade;
  const [cls, setCls, classes] = live?.choices.cls ?? sampleCls;
  const [subject, setSubject, subjects] = live?.choices.subject ?? sampleSubject;
  const [by, setBy, bys] = useChoice(['By Class', 'By Subject', 'By Teacher']);
  const [tab, setTab] = useState(rc.tabs[0]);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [selected, toggle] = useSelection();
  const found = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? rc.marks.filter((m) => `${m.name} ${m.adm}`.toLowerCase().includes(q)) : rc.marks;
  }, [rc.marks, query]);
  const pages = live ? Math.max(1, Math.ceil(found.length / PAGE_SIZE)) : 5;
  const at = Math.min(page, pages);
  const rows = live ? found.slice((at - 1) * PAGE_SIZE, at * PAGE_SIZE) : found;
  const showing = live
    ? found.length
      ? `Showing ${(at - 1) * PAGE_SIZE + 1}–${(at - 1) * PAGE_SIZE + rows.length} of ${found.length} students`
      : 'No students'
    : 'Showing 1–8 of 42 students';
  const student = rc.marks.find((m) => rowId(m) === w.picked) ?? rc.marks[0];
  const card = useCard(rc, student, live);
  const termName = live ? live.term : 'Term 1, 2026';
  const columns: readonly Column<MarkRow>[] = [
    { label: '#', width: 30, render: (m) => <Cell>{m.n}</Cell> },
    { label: 'Student Name', flex: 1.7, render: (m) => <Cell strong color={m.status === 'Needs Review' ? Maple.errorText : undefined}>{m.name}</Cell> },
    { label: 'Adm. No.', flex: 1, render: (m) => <Cell>{m.adm}</Cell> },
    { label: 'Class', flex: 0.7, render: (m) => <Cell>{m.cls}</Cell> },
    { label: 'Marks (100)', flex: 1, align: 'center', render: (m) => <Cell strong color={below(m) ? Maple.errorText : undefined}>{markText(m)}</Cell> },
    { label: 'Grade', flex: 0.7, align: 'center', render: (m) => <Cell strong color={below(m) ? Maple.errorText : undefined}>{m.grade}</Cell> },
    { label: 'Status', flex: 1.3, render: (m) => <StatusCell label={m.status} tone={STATUS_TONE[m.status]} /> },
  ];
  return (
    <AdminDesk me={a.me} search="Search students, classes, teachers, or reports..." active="Report Cards">
      <PageHead
        title="Report Cards"
        subtitle="Manage term examinations, moderation and publish official transcripts."
        right={
          <>
            <SelectBox label="Academic Year" value={year} options={years} onChange={setYear} />
            <SelectBox label="Term" value={term} options={terms} onChange={setTerm} />
            <SelectBox label="Grade" value={grade} options={grades} onChange={setGrade} />
            <SelectBox label="Class" value={cls} options={classes} onChange={setCls} />
          </>
        }
      />
      <Steps steps={rc.steps} current={w.step} done={w.finished} />
      <View style={styles.stats}>
        <StatRow stats={useStats(rc, w.published, live)} />
      </View>
      <View style={styles.row}>
        <View style={styles.main}>
          <Card style={styles.marksCard}>
            <UnderTabs items={rc.tabs} active={tab} onChange={setTab} size={15} />
            {tab === 'Marks Entry' ? (
              <>
                <View style={styles.tools}>
                  <SelectBox value={subject} options={subjects} onChange={setSubject} width={150} />
                  <SelectBox value={by} options={bys} onChange={setBy} width={120} />
                  <Search placeholder="Search by student name or admission no..." value={query} onChange={setQuery} style={styles.flex} />
                  <MiniBtn label="Import CSV" icon="download" onPress={() => (live ? live.importCsv() : toast(`Upload ${subject} marks for ${cls} from a spreadsheet.`))} />
                  <MiniBtn label="Export" icon="upload" onPress={() => (live ? live.exportCsv() : toast(`Exported ${subject} marks for ${cls} (CSV).`))} />
                </View>
                <DataTable
                  columns={columns}
                  rows={rows}
                  rowKey={rowId}
                  check
                  menu
                  selected={selected}
                  onToggle={toggle}
                  rowStyle={(m) => [m.status === 'Needs Review' && styles.rowAlert, rowId(m) === w.picked && styles.rowPicked]}
                  onMenu={(m) => {
                    w.setPicked(rowId(m));
                    if (live) return live.openMark(m);
                    toast(m.status === 'Needs Review' ? `${m.name} scored ${m.marks}: below the pass mark. Moderate or ask the teacher to re-check.` : `Showing ${m.name}'s report card.`);
                  }}
                />
                <View style={styles.pagerWrap}>
                  <Pager pages={pages} page={at} onPage={setPage} label={showing} />
                </View>
              </>
            ) : tab === 'Learning Passport' ? (
              <View style={styles.passport}>
                <Pic source={live ? live.card?.seal : rc.preview?.seal} style={styles.passportSeal} />
                <View style={styles.flex}>
                  <Text style={styles.flowTitle}>Cryptographically signed term transcripts</Text>
                  <Text style={styles.flowBody}>Each published report card is signed with the school’s key and recorded on the learner’s Maple Learning Passport. Anyone with the verification ID or QR code can confirm it is genuine and unchanged.</Text>
                  <Text style={[styles.flowBody, styles.passportState]}>
                    {w.published ? `${live ? live.stats.signed : 42} transcripts signed for ${termName}.` : `Nothing signed yet for ${termName}.`}
                  </Text>
                </View>
              </View>
            ) : (
              <View style={styles.tabBody}>{tab === 'Publish' ? <Publish rc={rc} w={w} live={live} /> : <Moderation rc={rc} w={w} />}</View>
            )}
          </Card>
          <View style={styles.bottom}>
            <View style={styles.flex}>
              <Moderation rc={rc} w={w} />
            </View>
            <View style={styles.flex}>
              <Publish rc={rc} w={w} live={live} />
            </View>
          </View>
        </View>
        <Card style={styles.previewCard}>
          <CardHead
            title="Report Card Preview"
            size={16}
            right={<MiniBtn label="Download PDF" icon="download" onPress={() => (live ? live.downloadPdf() : toast(`Downloading ${student?.name}'s Term 1 report card (PDF)…`))} />}
          />
          {card ? <ReportCard card={card} /> : <Text style={styles.flowBody}>{rc.marks.length ? 'Loading the report card…' : 'No learners in this class yet.'}</Text>}
        </Card>
      </View>
    </AdminDesk>
  );
}

/** The phone reference: term and class, the four steps, the counts, then each stage as a row. */
export function ReportCardsPhone({ a, live }: { a: Admin; live?: ReportCardsLive }) {
  const rc = a.reportCards;
  const w = useWorkflow(rc, live);
  const sampleTerm = useChoice(['Term 1, 2026', 'Term 2, 2026', 'Term 3, 2026']);
  const sampleCls = useChoice(rc.classes);
  const [term, setTerm, terms] = live ? withYear(live.choices.term, live.choices.year[0]) : sampleTerm;
  const [cls, setCls, classes] = live?.choices.cls ?? sampleCls;
  const [view, setView] = useState<'home' | 'marks' | 'card'>('home');
  const [entering, setEntering] = useState(false);
  const student = rc.marks.find((m) => rowId(m) === w.picked) ?? rc.marks[0];
  const card = useCard(rc, student, live);
  const s = live?.stats;
  const tiles: readonly { value: string; label: string; icon: 'people' | 'book' | 'check' | 'clock'; tone: Tone }[] = [
    { value: s ? String(s.students) : '42', label: 'Students', icon: 'people', tone: 'blue' },
    { value: s ? String(s.subjects) : '6', label: 'Subjects', icon: 'book', tone: 'purple' },
    { value: s ? String(s.submitted) : '28', label: 'Submitted', icon: 'check', tone: 'green' },
    { value: s ? String(s.pending + s.review) : '14', label: 'Pending', icon: 'clock', tone: 'orange' },
  ];
  const subject = live ? live.choices.subject[0] : 'Mathematics';
  const termName = live ? live.term : 'Term 1, 2026';
  const openMarks = (enter: boolean) => {
    setEntering(enter);
    setView('marks');
  };
  if (view !== 'home') {
    return (
      <AdminPhone me={a.me}>
        <PageHead title={view === 'marks' ? 'Marks' : 'Report Card'} subtitle={view === 'marks' ? `${subject} • ${cls}` : `${student?.name ?? ''} • ${termName}`} phone onBack={() => setView('home')} />
        {view === 'marks'
          ? rc.marks.map((m) => (
              <Pressable
                key={rowId(m)}
                style={[styles.markCard, m.status === 'Needs Review' && styles.rowAlert]}
                onPress={() => {
                  w.setPicked(rowId(m));
                  if (live && entering) return live.openMark(m);
                  setView('card');
                }}
                accessibilityRole="button"
                accessibilityLabel={`${m.name}: ${markText(m)}, grade ${m.grade}, ${m.status}`}>
                <View style={styles.flex}>
                  <Text style={styles.flowTitle}>{m.name}</Text>
                  <Text style={styles.flowBody}>{`${m.adm}  •  ${m.cls}`}</Text>
                </View>
                <Text style={[styles.markNum, below(m) && styles.red]}>{markText(m)}</Text>
                <Text style={[styles.markGrade, below(m) && styles.red]}>{m.grade}</Text>
                <StatusCell label={m.status} tone={STATUS_TONE[m.status]} />
              </Pressable>
            ))
          : card
            ? <ReportCard card={card} />
            : <Text style={styles.flowBody}>{rc.marks.length ? 'Loading the report card…' : 'No learners in this class yet.'}</Text>}
        {view === 'card' ? <Btn label="Download PDF" icon="download" onPress={() => (live ? live.downloadPdf() : toast(`Downloading ${student?.name}'s report card (PDF)…`))} height={52} /> : null}
      </AdminPhone>
    );
  }
  return (
    <AdminPhone me={a.me}>
      <PageHead title="Report Cards" subtitle="View marks, moderation status and publish term reports." phone />
      <View style={styles.phoneSelects}>
        <SelectBox value={term} options={terms} onChange={setTerm} style={styles.flex} />
        <SelectBox value={cls} options={classes} onChange={setCls} style={styles.flex} />
      </View>
      <Steps steps={rc.steps.map((st) => ({ title: st.title.replace(' Entry', '') }))} current={w.step} done={w.finished} compact />
      <View style={styles.tiles}>
        {tiles.map((t) => (
          <View key={t.label} style={[styles.tile, { backgroundColor: TONES[t.tone].soft }]}>
            <Icon name={t.icon} size={30} color={TONES[t.tone].solid} />
            <Text style={styles.tileValue}>{t.value}</Text>
            <Text style={styles.tileLabel}>{t.label}</Text>
          </View>
        ))}
      </View>
      <BigButton label="Review Marks" onPress={() => openMarks(false)} />
      <MenuRow icon="edit" tone="blue" title="Enter / Edit Marks" body="View and edit student marks" onPress={() => openMarks(true)} />
      <MenuRow icon="check" tone="green" title="Moderation" body={w.done.includes('Subject Moderation') ? 'Completed' : 'Review and moderate marks'} onPress={() => w.approve('Subject Moderation')} />
      <MenuRow
        icon="clock"
        tone="orange"
        title="Approval"
        body={w.ready ? 'Approved by class and head teacher' : 'Submit for school approval'}
        onPress={() => {
          if (live) {
            const next = APPROVALS.find((t) => !w.done.includes(t));
            return next ? w.approve(next) : toast('Approved by the class teacher and the head teacher.');
          }
          w.approve('Class Teacher Approval');
          w.approve('Head Teacher Approval');
        }}
      />
      <MenuRow icon="book" tone="purple" title="Publish Report Cards" body="Issue to parents (PDF + Learning Passport)" onPress={w.publish} />
      <MenuRow icon="doc" tone="blue" title="View Published Reports" body="Track downloads and parent access" onPress={() => setView('card')} />
      <ListCard title="Recent Activity" onAll={() => (live ? live.allActivity() : toast('All report card activity this term.'))}>
        {rc.activity.map((x, i) => (
          <ListRow key={`${x.title}-${x.when}`} last={i === rc.activity.length - 1} lead={<IconTile icon={x.icon} tone={x.tone} solid size={34} radius={17} />} title={x.title} body={x.when} />
        ))}
      </ListCard>
    </AdminPhone>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  dim: { opacity: 0.55 },
  red: { color: Maple.errorText },
  stats: { marginTop: 16 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 16, marginTop: 16 },
  main: { flex: 1, minWidth: 0, gap: 16 },
  marksCard: { gap: 14, padding: 14 },
  tools: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  rowAlert: { backgroundColor: Maple.errorSoft },
  rowPicked: { backgroundColor: Maple.blueSoft },
  pagerWrap: { marginTop: -4 },
  tabBody: { gap: 12 },
  passport: { flexDirection: 'row', alignItems: 'flex-start', gap: 16, padding: 16, borderRadius: 12, backgroundColor: Maple.blueSoft },
  passportSeal: { width: 54, height: 56 },
  passportState: { marginTop: 8, color: NAVY, fontWeight: '600' },
  bottom: { flexDirection: 'row', gap: 16 },
  sideCard: { gap: 6, padding: 16 },
  flowRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  line: { borderTopWidth: 1, borderColor: LINE },
  flowTitle: { fontSize: 15, fontWeight: '600', color: BLUE },
  flowBody: { marginTop: 2, fontSize: 13, color: BODY },
  previewCard: { width: 372, gap: 12, padding: 14 },
  rc: { padding: 5, borderRadius: 4, borderWidth: 2, borderColor: GOLD, backgroundColor: Maple.warningSoft },
  rcInner: { alignItems: 'center', gap: 4, padding: 12, borderWidth: 1, borderColor: Palette.amber300, backgroundColor: WHITE },
  rcLeaf: { width: 34, height: 36 },
  rcSchool: { fontSize: 15, fontWeight: '700', color: NAVY_DARK, textAlign: 'center' },
  rcTitle: { fontSize: 13, fontWeight: '800', color: NAVY_DARK },
  rcYear: { fontSize: 10.5, color: BODY },
  rcInfo: { alignSelf: 'stretch', gap: 2, marginVertical: 8 },
  rcInfoRow: { flexDirection: 'row' },
  rcKey: { width: 92, fontSize: 10.5, color: BODY },
  rcVal: { flex: 1, fontSize: 10.5, fontWeight: '600', color: NAVY_DARK },
  rcTable: { alignSelf: 'stretch', borderWidth: 1, borderColor: Maple.borderStrong },
  rcRow: { flexDirection: 'row', alignItems: 'center', minHeight: 21, paddingHorizontal: 5, borderBottomWidth: 1, borderColor: Maple.disabledBorder },
  rcHead: { backgroundColor: NAVY_DARK },
  rcHeadText: { fontSize: 9.5, fontWeight: '700', color: WHITE },
  rcSubj: { flex: 1.5, minWidth: 0 },
  rcNum: { width: 54, textAlign: 'center' },
  rcComment: { flex: 1.5, minWidth: 0 },
  rcCell: { fontSize: 9.5, color: Maple.navy },
  rcCellStrong: { fontSize: 9.5, fontWeight: '700', color: NAVY_DARK },
  rcCommentBox: { alignSelf: 'stretch', gap: 3, marginTop: 8, padding: 7, borderWidth: 1, borderColor: Maple.disabledBorder },
  rcSigs: { alignSelf: 'stretch', flexDirection: 'row', gap: 10, marginTop: 8 },
  rcSig: { flex: 1, gap: 1 },
  rcSigImg: { width: 80, height: 34 },
  rcFoot: { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10, paddingTop: 8, borderTopWidth: 1, borderColor: Palette.amber300 },
  rcFootTitle: { fontSize: 11, fontWeight: '700', color: NAVY_DARK },
  rcSeal: { width: 34, height: 36 },
  rcQr: { width: 46, height: 48 },
  phoneSelects: { flexDirection: 'row', gap: 10 },
  tiles: { flexDirection: 'row', gap: 8 },
  tile: { flex: 1, minWidth: 0, alignItems: 'center', gap: 4, paddingVertical: 14, borderRadius: 14 },
  tileValue: { fontSize: 24, fontWeight: '800', color: NAVY },
  tileLabel: { fontSize: 12.5, color: BODY },
  markCard: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: LINE, backgroundColor: WHITE },
  markNum: { fontSize: 17, fontWeight: '800', color: NAVY },
  markGrade: { width: 28, fontSize: 15, fontWeight: '700', color: NAVY, textAlign: 'center' },
});
