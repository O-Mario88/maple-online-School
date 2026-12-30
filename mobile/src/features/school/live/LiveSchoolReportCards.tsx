/**
 * School admin › Report Cards in real builds: the design's own page (ReportCardsDesk on a desk, ReportCardsPhone on a
 * phone, each in the school-admin frame) on the school's marks from the Go API. The terms, classes, subjects, marks,
 * counts, sign-offs, activity and the picked learner's card are the API's; the pickers ask the API; a learner's row
 * opens the mark sheet; Import CSV, Export, the sign-offs, Publish and Download PDF send to it, which refuses anything
 * out of turn. Before publishing, a school that runs the co-curricular programme is told which learners have no record.
 */
import { useMemo, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { Button, EmptyState, ErrorText, Loading, Screen, useShell } from '@/components/ui';
import { type Admin, ReportCardsDesk, type ReportCardsLive, ReportCardsPhone } from '@/features/school/admin/ReportCardViews';
import { AdminDesk, AdminPhone, PageHead } from '@/features/school/kit/AdminKit';
import { CorrectBox } from '@/features/school/report-cards/CorrectBox';
import { MarkSheet } from '@/features/school/report-cards/MarkSheet';
import { type PageQuery, REOPENED, useReportCard, useReportCardsActions, useReportCardsPage } from '@/features/school/report-cards/report-cards-api';
import {
  activityFromApi,
  cardView,
  doneFromSignoffs,
  marksFromApi,
  MODERATION,
  PUBLISH,
  STEPS,
  stepOf,
  TABS,
  termLabel,
} from '@/features/school/report-cards/report-cards-data';
import { gradeName, termParts } from '@/features/school/timetable/timetable-data';
import { API_URL } from '@/lib/api/client';
import { useMe } from '@/lib/auth/auth-context';
import { saveCsv } from '@/lib/files/save-csv';
import { saveFile } from '@/lib/files/save-file';
import { useUnreadCount } from '@/lib/inbox/queries';
import { pickUpload } from '@/lib/pick-file';
import { countOf } from '@/lib/plural';
import { coCurricularSchools, leaderSchools, type SchoolRef } from '@/lib/roles';
import { adminMe } from '@/lib/school/admin-me';
import { useUnrecorded } from '@/lib/school/cocurricular-queries';
import { toast } from '@/lib/toast';

const TITLE = 'Report Cards';
const SEARCH = 'Search students, classes, teachers, or reports...';
const FIRST = '1';

const absolute = (url: string) => (url.startsWith('/') ? API_URL.replace(/\/+$/, '') + url : url);
const unique = (xs: readonly string[]) => [...new Set(xs)];
const origin = () => (Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : '');
const fileName = (...parts: string[]) => parts.join('-').replace(/[^A-Za-z0-9-]+/g, '-').replace(/-+/g, '-');

function ReportCards({ school, runsProgramme }: { school: SchoolRef; runsProgramme: boolean }) {
  const { wide } = useShell();
  const me = useMe();
  const unread = useUnreadCount();
  const act = useReportCardsActions(school.id);
  const [query, setQuery] = useState<PageQuery>({});
  const [picked, setPicked] = useState(FIRST);
  const [marking, setMarking] = useState<number | null>(null);
  const [warned, setWarned] = useState(false);
  const page = useReportCardsPage(school.id, query);
  const p = page.data;
  const term = p?.term?.id;
  const cls = p?.class?.id;
  const where = useMemo(() => (term && cls ? { term, class: cls } : null), [term, cls]);
  const learner = p ? (p.learners[Number(picked) - 1] ?? p.learners[0]) : undefined;
  const card = useReportCard(school.id, where, learner?.id ?? null);
  const unrecorded = useUnrecorded(school.id, term ?? 0, runsProgramme && term !== undefined);
  const person = useMemo(() => (me.data ? adminMe(me.data, school.id, unread.data ?? 0) : { name: '', role: '', initial: '', notifications: 0 }), [me.data, school.id, unread.data]);

  const view = useMemo(() => {
    if (!p || !p.class || !p.term || !where) return null;
    const cls = p.class;
    const subject = p.subject;
    const marksAt = subject ? { ...where, subject: subject.id } : null;
    const go = (change: PageQuery) => {
      setPicked(FIRST);
      setWarned(false);
      setQuery((q) => ({ ...q, ...change }));
    };
    const terms = p.terms.map((t) => ({ ...t, ...termParts(t) }));
    const current = terms.find((t) => t.id === p.term?.id);
    const years = unique(terms.map((t) => t.year)).sort().reverse();
    const grades = unique(p.classes.map((c) => gradeName(c.grade)));
    const inGrade = p.classes.filter((c) => c.grade === cls.grade);
    const said = (r: { error?: string }, ok: string) => toast(r.error ?? ok);
    const needsSubject = () => toast('This class has no subjects on its timetable this term yet.');

    const live: ReportCardsLive = {
      choices: {
        year: [current?.year ?? '', (y) => go({ term: (terms.find((t) => t.year === y && t.active) ?? terms.find((t) => t.year === y))?.id }), years],
        term: [current?.term ?? '', (n) => go({ term: terms.find((t) => t.year === current?.year && t.term === n)?.id }), terms.filter((t) => t.year === current?.year).map((t) => t.term)],
        termOfAny: [termLabel(p.term), (n) => go({ term: p.terms.find((t) => termLabel(t) === n)?.id }), p.terms.map(termLabel)],
        grade: [gradeName(cls.grade), (g) => go({ class: p.classes.find((c) => gradeName(c.grade) === g)?.id, subject: undefined }), grades],
        cls: [cls.name, (n) => go({ class: p.classes.find((c) => c.name === n)?.id, subject: undefined }), inGrade.map((c) => c.name)],
        subject: [subject?.name ?? '', (n) => go({ subject: p.subjects.find((s) => s.name === n)?.id }), p.subjects.map((s) => s.name)],
      },
      stats: {
        students: p.counts.learners,
        subjects: p.counts.subjects,
        submitted: p.counts.submitted,
        pending: p.counts.pending,
        review: p.counts.needs_review,
        published: p.counts.published,
        signed: p.counts.signed,
      },
      term: termLabel(p.term),
      done: doneFromSignoffs(p.signoffs),
      published: p.counts.learners > 0 && p.counts.published >= p.counts.learners,
      card: card.data ? cardView(card.data, { absolute, origin: origin() }) : null,
      picked: [picked, setPicked],
      signOff: (title) => {
        const step = stepOf(title);
        if (!step) return;
        void act.signOff(where, step).then((r) => said(r, `${title} signed off for ${cls.name}.`));
      },
      publish: () => {
        const ids = new Set(p.learners.map((l) => l.id));
        // Only once all three steps are signed, so the API's own refusal comes first otherwise.
        const signed = p.signoffs.length === MODERATION.length;
        const missing = runsProgramme && signed ? (unrecorded.data?.learners ?? []).filter((l) => ids.has(l.id)).length : 0;
        if (missing > 0 && !warned) {
          setWarned(true);
          return toast(`${countOf(missing, 'learner')} in ${cls.name} ${missing === 1 ? 'has' : 'have'} no co-curricular record this term. Ask their patrons, or press Publish again to publish without it.`);
        }
        void act.publish(where).then((r) =>
          said(r, r.data ? `${countOf(r.data.published, 'report card')} published for ${cls.name}. Parents are told in their inbox, and each card is signed into the Maple Learning Passport.` : ''),
        );
      },
      importCsv: () => {
        if (!marksAt) return needsSubject();
        if (!pickUpload) return toast('Import marks from a spreadsheet on Maple’s website.');
        void pickUpload('.csv,text/csv').then(async (file) => {
          if (!file) return;
          const r = await act.importCsv(marksAt, await file.blob.text());
          said(r, r.data ? `${countOf(r.data.saved, `${subject?.name} mark`)} saved for ${cls.name} from ${file.name}.${r.data.reopened ? REOPENED : ''}` : '');
        });
      },
      exportCsv: () => {
        if (!marksAt) return needsSubject();
        void act.exportCsv(marksAt).then(async (r) => {
          if (r.data === undefined) return said(r, '');
          await saveCsv(`${fileName(cls.name, subject?.name ?? '', 'marks')}.csv`, r.data);
        });
      },
      openMark: (row) => {
        if (!marksAt) return needsSubject();
        setMarking(row.n - 1);
      },
      downloadPdf: () => {
        if (!learner) return;
        void act.pdf(where, learner.id).then(async (r) => {
          if (!r.data) return said(r, '');
          const problem = await saveFile(`${fileName(learner.name, termLabel(p.term), 'report-card')}.pdf`, r.data, 'application/pdf');
          if (problem) toast(problem);
        });
      },
      allActivity: () => toast(p.activity.length ? `${countOf(p.activity.length, 'recent step')} for ${cls.name} this term.` : `Nothing has happened in ${cls.name} this term yet.`),
    };
    const a: Admin = {
      me: person,
      years,
      terms: live.choices.term[2],
      reportCards: {
        steps: STEPS,
        grades,
        classes: live.choices.cls[2],
        subjects: live.choices.subject[2],
        tabs: TABS,
        marks: marksFromApi(p.learners, cls.name),
        moderation: MODERATION,
        publish: PUBLISH,
        activity: activityFromApi(p.activity),
      },
    };
    return { a, live, marksAt };
  }, [p, where, card.data, picked, warned, act, person, runsProgramme, unrecorded.data, learner]);

  if (view && p) {
    const Page = wide ? ReportCardsDesk : ReportCardsPhone;
    const sheetLearner = marking !== null ? p.learners[marking] : undefined;
    const correcting = p.can_correct && sheetLearner?.published && sheetLearner.mark !== null;
    return (
      <>
        <Page a={view.a} live={view.live} />
        {correcting && sheetLearner && view.marksAt && p.subject && p.term ? (
          <CorrectBox key={sheetLearner.id} learner={sheetLearner} subject={p.subject.name} term={termLabel(p.term)} where={view.marksAt} act={act} onClose={() => setMarking(null)} />
        ) : sheetLearner && view.marksAt && p.subject ? (
          <MarkSheet key={sheetLearner.id} learner={sheetLearner} subject={p.subject.name} where={view.marksAt} canMark={p.can_mark} act={act} onClose={() => setMarking(null)} />
        ) : null}
      </>
    );
  }
  const body = page.isError ? (
    <View style={styles.state}>
      <ErrorText message="Could not load your school’s report cards." />
      <Button label="Try again" icon="sync" variant="secondary" onPress={() => void page.refetch()} />
    </View>
  ) : p && !p.term ? (
    <EmptyState icon="calendar" title="Add a term first" body="Report cards belong to a term. Set your school’s terms in the timetable." />
  ) : p && !p.class ? (
    <EmptyState icon="school" title="No classes yet" body="Add your school’s classes in Academics and enrol their learners; their marks and report cards follow here." />
  ) : (
    <Loading label="Loading your school’s report cards" />
  );
  return wide ? (
    <AdminDesk me={person} search={SEARCH} active={TITLE}>
      <PageHead title={TITLE} subtitle="Manage term examinations, moderation and publish official transcripts." />
      {body}
    </AdminDesk>
  ) : (
    <AdminPhone me={person}>
      <PageHead title={TITLE} subtitle="View marks, moderation status and publish term reports." phone />
      {body}
    </AdminPhone>
  );
}

/** Real builds: the report cards of the school the person leads. */
export function LiveSchoolReportCards() {
  const me = useMe();
  const school = me.data ? leaderSchools(me.data.memberships)[0] : undefined;
  const runsProgramme = me.data && school ? coCurricularSchools(me.data.memberships).some((s) => s.id === school.id) : false;
  if (me.data && !school) {
    return (
      <Screen title={TITLE}>
        <EmptyState icon="clipboard" title="For school leaders" body="Your school’s leaders moderate, approve and publish report cards here. Teachers enter their class’s marks from their class space." />
      </Screen>
    );
  }
  return school ? <ReportCards key={school.id} school={school} runsProgramme={runsProgramme} /> : <Loading label="Loading your schools" />;
}

const styles = StyleSheet.create({
  state: { alignItems: 'flex-start', gap: 12, paddingVertical: 24 },
});
