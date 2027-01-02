/**
 * The Assessments tab on Students, as Edwin approved it on 2 January 2027: every test, assignment, paper, activity,
 * project and exercise the classes did, and one of them question by question with what Maple suggests. Who was not
 * marked is left out of every figure and said so. Nothing here changes a mark.
 */
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Button, Card, EmptyState, ErrorText, Loading, PageColumns, Tap, useShell } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { viewedProgressHref } from '@/features/learner/progress/ViewedProgressScreen';
import { Drawer, SelectBox } from '@/features/teacher/marking/marking-parts';
import { dayMonthYear } from '@/lib/format/dates';
import { toast } from '@/lib/toast';

import { BandPill, BoxFace, FilterBox, filterSlot, ScoreBar, Tile } from './parts';
import { type Choice, doubtWords, type Filters, groupChoices, kindWords, type Learner, learnersBy, markedLine, moreChoices, moreCount, needSupport, NO_FILTERS, percentWords, type Purpose, type Question, questionWords, readyForMore, type Results, subjectChoices, termChoices, type Work, type WorkResult, worksShown } from './results-data';

/** The rows a list begins with. */
const ROWS = 12;
const RAIL_ROWS = 3;
const CLASS_LEAST = 5;

export interface Reading<T> {
  readonly data: T | null;
  readonly error: string | null;
  readonly onRetry: () => void;
}

interface ViewProps {
  readonly list: Reading<Results>;
  readonly filters: Filters;
  readonly onFilters: (f: Filters) => void;
  /** The piece of work that is open, '' for the list. */
  readonly open: string;
  readonly onOpen: (key: string) => void;
  readonly onBack: () => void;
  readonly result: Reading<WorkResult>;
  readonly onCheck: (question: string, fine: boolean) => Promise<void>;
  readonly onSet: (purpose: Purpose) => void;
}

function FilterRow({ results, filters: f, onFilters }: { results: Results; filters: Filters; onFilters: (f: Filters) => void }) {
  const [more, setMore] = useState(false);
  const { kinds, topics, bands } = moreChoices(results.assessments);
  const held = moreCount(f);
  const pick = (part: Partial<Filters>) => onFilters({ ...f, ...part });
  const box = (label: string, choices: readonly Choice[], key: 'kind' | 'topic' | 'band') => <SelectBox label={label} showLabel value={f[key]} options={choices} onChange={(v) => pick({ [key]: v })} />;
  return (
    <View style={st.filters}>
      <FilterBox label="Class" choices={groupChoices(results.classes)} chosen={f.group} onPick={(group) => pick({ group })} />
      <FilterBox label="Subject" choices={subjectChoices(results.classes)} chosen={f.subject} onPick={(subject) => pick({ subject })} />
      <FilterBox label="Term" choices={termChoices(results.terms)} chosen={f.term} onPick={(term) => pick({ term })} />
      <Pressable style={filterSlot} onPress={() => setMore(true)} accessibilityRole="button" accessibilityLabel={held ? `More filters, ${held} on` : 'More filters'}>
        <BoxFace words={held ? `More filters (${held})` : 'More filters'} />
      </Pressable>
      <Drawer visible={more} title="More filters" onClose={() => setMore(false)} footer={<Button label="Show the results" block onPress={() => setMore(false)} />}>
        {box('Kind of work', kinds, 'kind')}
        {box('Topic', topics, 'topic')}
        {box('What Maple suggests', bands, 'band')}
        {held ? <Button label="Clear these filters" variant="secondary" block onPress={() => pick({ kind: '', topic: '', band: '' })} /> : null}
      </Drawer>
    </View>
  );
}

function WorkRow({ w, wide, first, onOpen }: { w: Work; wide: boolean; first: boolean; onOpen: () => void }) {
  const about = [kindWords(w.kind), w.subject, w.topics.slice(0, 2).join(', '), dayMonthYear(w.marked_at ?? w.set_at)].filter(Boolean).join(' · ');
  const marked = `${w.summary.marked} of ${w.learners} marked`;
  return (
    <Tap label={`${w.title}, ${marked}`} onPress={onOpen} style={[wide ? st.row : st.block, !first && st.ruled]} hoverStyle={st.hover}>
      <View style={wide ? st.wWork : undefined}>
        <Text style={st.title}>{w.title}</Text>
        <Text style={st.under}>{about}</Text>
      </View>
      {wide ? <Text style={[st.cell, st.wMarked]}>{marked}</Text> : null}
      <View style={wide ? st.wScore : undefined}>
        <ScoreBar percent={w.summary.average} />
      </View>
      <View style={wide ? st.wBand : st.last}>
        <BandPill band={w.summary.band} />
        {wide ? null : <Text style={st.under}>{marked}</Text>}
      </View>
    </Tap>
  );
}

function Head({ cells, table = false }: { cells: readonly { words: string; style: object }[]; table?: boolean }) {
  return (
    <View style={[st.row, st.head]} role={table ? 'row' : undefined}>
      {cells.map((c) => (
        <Text key={c.words} role={table ? 'columnheader' : undefined} style={[st.headText, c.style]}>
          {c.words}
        </Text>
      ))}
    </View>
  );
}

function WorkList({ results, filters, onFilters, onOpen }: { results: Results; filters: Filters; onFilters: (f: Filters) => void; onOpen: (key: string) => void }) {
  const { wide } = useShell();
  const [all, setAll] = useState(false);
  const works = worksShown(results.assessments, filters);
  const shown = all ? works : works.slice(0, ROWS);
  const narrowed = JSON.stringify(filters) !== JSON.stringify(NO_FILTERS);
  if (works.length === 0) {
    return (
      <Card>
        <EmptyState
          icon="clipboard"
          title={narrowed ? 'Nothing matches these filters' : 'No results yet'}
          body={narrowed ? 'Choose another class, term or kind of work.' : 'Results show here once learners hand work in and it is marked.'}
          action={narrowed ? <Button label="Clear the filters" variant="secondary" onPress={() => onFilters(NO_FILTERS)} /> : undefined}
        />
      </Card>
    );
  }
  return (
    <Card title="All assessments" subtitle="The newest marked first. Press one to see it question by question.">
      <View>
        {wide ? <Head cells={[{ words: 'Work', style: st.wWork }, { words: 'Marked', style: st.wMarked }, { words: 'Average', style: st.wScore }, { words: 'Maple suggests', style: st.wBand }]} /> : null}
        {shown.map((w, i) => (
          <WorkRow key={w.key} w={w} wide={wide} first={i === 0} onOpen={() => onOpen(w.key)} />
        ))}
      </View>
      {shown.length < works.length ? <Button label={`Show all ${works.length}`} variant="secondary" block onPress={() => setAll(true)} /> : null}
    </Card>
  );
}

function QuestionRow({ q, d, wide, first, onLearners }: { q: Question; d: WorkResult; wide: boolean; first: boolean; onLearners: () => void }) {
  const { title, under } = questionWords(q, d);
  const learners = (
    <Tap label={`See learners on ${d.rubric ? title : `question ${q.number}`}`} onPress={onLearners} style={st.link} hoverStyle={st.hover}>
      <Text style={st.linkText}>See learners</Text>
    </Tap>
  );
  if (!wide) {
    return (
      <Tap label={`${q.number}. ${title}, ${percentWords(q.percent)}. See learners`} onPress={onLearners} style={[st.block, !first && st.ruled, q.doubt !== null && st.doubted, q.doubt !== null && st.doubtedBlock]} hoverStyle={st.hover}>
        <View style={st.top}>
          <Text style={[st.title, st.grow]}>{`${q.number}. ${title}`}</Text>
          <Text style={st.percent}>{percentWords(q.percent)}</Text>
        </View>
        <BandPill band={q.band} check={q.doubt !== null} />
      </Tap>
    );
  }
  return (
    <View role="row" style={[st.row, !first && st.ruled, q.doubt !== null && st.doubted]}>
      <Text role="cell" style={[st.title, st.wNumber]}>{q.number}</Text>
      <View role="cell" style={st.wQuestion}>
        <Text style={st.title} numberOfLines={3}>
          {title}
        </Text>
        {under ? (
          <Text style={st.under} numberOfLines={2}>
            {under}
          </Text>
        ) : null}
      </View>
      <View role="cell" style={st.wScore}>
        <ScoreBar percent={q.percent} />
      </View>
      <View role="cell" style={st.wBand}>
        <BandPill band={q.band} check={q.doubt !== null} />
      </View>
      <View role="cell">{learners}</View>
    </View>
  );
}

/** A question that may be at fault, before anything is taught again. */
function Doubt({ q, wide, onOpen, onFine }: { q: Question; wide: boolean; onOpen: () => void; onFine: () => void }) {
  return (
    <View style={[st.warn, wide && st.warnWide]}>
      <View style={wide ? st.warnWords : undefined}>
        <Text style={st.warnTitle}>{`Question ${q.number} may be the problem, not the class.`}</Text>
        <Text style={st.warnText}>{doubtWords(q)}</Text>
      </View>
      <View style={st.warnButtons}>
        <Button label={`Open question ${q.number}`} variant="secondary" onPress={onOpen} />
        <Button label="The question is fine" variant="secondary" onPress={onFine} />
      </View>
    </View>
  );
}

function LearnersBox({ title, subtitle, rows, onClose }: { title: string; subtitle?: string; rows: readonly { learner: Learner; percent: number | null }[]; onClose: () => void }) {
  return (
    <Drawer visible title={title} subtitle={subtitle} onClose={onClose}>
      <View>
        {rows.map(({ learner, percent }, i) => (
          <Tap
            key={learner.id}
            label={`${learner.name}, ${percent === null ? 'not marked' : `${percent}%`}. Opens their progress`}
            onPress={() => {
              onClose();
              router.push(viewedProgressHref(learner.id, learner.name));
            }}
            style={[st.person, i > 0 && st.ruled]}
            hoverStyle={st.hover}>
            <Text style={[st.cell, st.grow]}>{learner.name}</Text>
            <Text style={percent === null ? st.under : st.percent}>{percent === null ? 'Not marked' : `${percent}%`}</Text>
          </Tap>
        ))}
      </View>
    </Drawer>
  );
}

function QuestionBox({ q, d, onFine, onClose }: { q: Question; d: WorkResult; onFine: (fine: boolean) => void; onClose: () => void }) {
  return (
    <Drawer
      visible
      title={`Question ${q.number}`}
      subtitle={[q.topic, q.outcome].filter(Boolean).join(' · ') || undefined}
      onClose={onClose}
      footer={<Button label={q.checked ? 'Ask me to check it again' : 'The question is fine'} variant="secondary" block onPress={() => onFine(!q.checked)} />}>
      <Text style={st.asked}>{q.name}</Text>
      {q.detail ? (
        <View style={st.guide}>
          <Text style={st.guideLabel}>{d.rubric ? 'What it asks for' : 'The answer or marking guide'}</Text>
          <Text style={st.cell}>{q.detail}</Text>
        </View>
      ) : null}
      <Text style={st.under}>{q.checked ? 'You said this question is fine.' : doubtWords(q)}</Text>
    </Drawer>
  );
}

function RailCard({ title, rows, more, action, primary, onMore, onAction }: { title: string; rows: readonly Learner[]; more: string; action: string; primary: boolean; onMore: () => void; onAction: () => void }) {
  return (
    <Card title={title}>
      <View>
        {rows.slice(0, RAIL_ROWS).map((l) => (
          <View key={l.id} style={[st.person, st.ruled]}>
            <Text style={[st.cell, st.grow]}>{l.name}</Text>
            <Text style={st.percent}>{percentWords(l.percent)}</Text>
          </View>
        ))}
      </View>
      {rows.length > RAIL_ROWS ? (
        <Tap label={more} onPress={onMore} style={st.more} hoverStyle={st.hover}>
          <Text style={st.linkText}>{more}</Text>
        </Tap>
      ) : null}
      <Button label={action} variant={primary ? 'primary' : 'secondary'} block onPress={onAction} />
    </Card>
  );
}

type Box = { readonly kind: 'question'; readonly key: string } | { readonly kind: 'learners'; readonly key: string } | { readonly kind: 'support' | 'ready' };

function OneWork({ d, onBack, onCheck, onSet }: { d: WorkResult; onBack: () => void; onCheck: (question: string, fine: boolean) => Promise<void>; onSet: (purpose: Purpose) => void }) {
  const { wide } = useShell();
  const [box, setBox] = useState<Box | null>(null);
  const s = d.summary;
  const low = needSupport(d);
  const ready = readyForMore(d);
  const inBox = box && 'key' in box ? d.questions.find((q) => q.key === box.key) : undefined;
  const close = () => setBox(null);
  const check = async (key: string, fine: boolean) => {
    try {
      await onCheck(key, fine);
      close();
      toast(fine ? 'Noted. What Maple suggests for it now counts the class’s answers.' : 'Maple will ask you to check it again.');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Not saved. Try again.');
    }
  };
  const named = (rows: readonly Learner[]) => rows.map((learner) => ({ learner, percent: learner.percent }));
  const tiles = [
    { label: 'Average', value: percentWords(s.average) },
    ...(wide ? [{ label: 'Highest', value: percentWords(s.highest) }, { label: 'Lowest', value: percentWords(s.lowest) }] : []),
    { label: wide ? 'Need support' : 'Support', value: s.support },
    { label: wide ? 'Ready for more' : 'More', value: s.ready },
    ...(wide && s.outcomes > 0 ? [{ label: 'Outcomes to reteach', value: `${s.reteach} of ${s.outcomes}` }] : []),
  ];
  return (
    <PageColumns
      rail={
        <>
          {low.length > 0 ? (
            <RailCard title={low.length === 1 ? '1 learner needs support' : `${low.length} learners need support`} rows={low} more={`See all ${low.length}`} action="Set support" primary onMore={() => setBox({ kind: 'support' })} onAction={() => onSet('support')} />
          ) : null}
          {ready.length > 0 ? (
            <RailCard title={ready.length === 1 ? '1 is ready for more' : `${ready.length} are ready for more`} rows={ready} more={`See all ${ready.length}`} action="Set a challenge" primary={false} onMore={() => setBox({ kind: 'ready' })} onAction={() => onSet('challenge')} />
          ) : null}
          {low.length === 0 && ready.length === 0 ? (
            <Card title="Set something to study">
              <Text style={st.under}>{s.marked === 0 ? 'Nobody is marked on this yet.' : 'Nobody marked is below half, or ready for harder work yet.'}</Text>
              <Button label="Set support" variant="secondary" block onPress={() => onSet('support')} />
            </Card>
          ) : null}
        </>
      }>
      <Card>
        <View style={st.heading}>
          <Tap label="All assessments" onPress={onBack} style={st.back} hoverStyle={st.hover}>
            <Text style={st.linkText}>All assessments</Text>
          </Tap>
          <Text style={st.workTitle} accessibilityRole="header" aria-level={2}>
            {d.title}
          </Text>
          <Text style={st.under}>{markedLine(d)}</Text>
        </View>
        <View style={st.tiles}>
          {tiles.map((t) => (
            <Tile key={t.label} label={t.label} value={t.value} wide={wide} />
          ))}
        </View>
        {s.marked > 0 && s.marked < CLASS_LEAST ? <Text style={st.note}>Fewer than five are marked, so Maple suggests nothing for the class yet. Each learner’s own result still shows.</Text> : null}
        {d.questions.length === 0 ? (
          <Text style={st.note}>This work was marked as a whole, not question by question. Press Set support to choose what to study.</Text>
        ) : (
          <View role={wide ? 'table' : undefined} accessibilityLabel={wide ? 'Each question' : undefined}>
            {wide ? <Head table cells={[{ words: 'Q', style: st.wNumber }, { words: d.rubric ? 'What it was marked on' : 'Topic and outcome', style: st.wQuestion }, { words: d.rubric ? 'Marks got' : 'Got it right', style: st.wScore }, { words: 'Maple suggests', style: st.wBand }, { words: 'Learners', style: st.wLink }]} /> : null}
            {d.questions.map((q, i) => (
              <QuestionRow key={q.key} q={q} d={d} wide={wide} first={i === 0} onLearners={() => setBox({ kind: 'learners', key: q.key })} />
            ))}
          </View>
        )}
        {d.questions
          .filter((q) => q.doubt !== null)
          .map((q) => (
            <Doubt key={q.key} q={q} wide={wide} onOpen={() => setBox({ kind: 'question', key: q.key })} onFine={() => void check(q.key, true)} />
          ))}
      </Card>
      {box?.kind === 'question' && inBox ? <QuestionBox q={inBox} d={d} onFine={(fine) => void check(inBox.key, fine)} onClose={close} /> : null}
      {box?.kind === 'learners' && inBox ? <LearnersBox title={d.rubric ? inBox.name : `Question ${inBox.number}`} subtitle={d.rubric ? undefined : questionWords(inBox, d).title} rows={learnersBy(d, inBox.key)} onClose={close} /> : null}
      {box?.kind === 'support' ? <LearnersBox title="Who needs support" rows={named(low)} onClose={close} /> : null}
      {box?.kind === 'ready' ? <LearnersBox title="Who is ready for more" rows={named(ready)} onClose={close} /> : null}
    </PageColumns>
  );
}

function Waiting({ reading, label, onBack }: { reading: Reading<unknown>; label: string; onBack?: () => void }) {
  return (
    <Card>
      {reading.error ? (
        <>
          <ErrorText message={reading.error} />
          <View style={st.warnButtons}>
            <Button label="Try again" variant="secondary" onPress={reading.onRetry} />
            {onBack ? <Button label="All assessments" variant="secondary" onPress={onBack} /> : null}
          </View>
        </>
      ) : (
        <Loading label={label} />
      )}
    </Card>
  );
}

export function AssessmentsView({ list, filters, onFilters, open, onOpen, onBack, result, onCheck, onSet }: ViewProps) {
  if (!list.data) return <Waiting reading={list} label="Loading your classes’ results" />;
  return (
    <>
      <FilterRow results={list.data} filters={filters} onFilters={onFilters} />
      {open === '' ? (
        <View>
          <WorkList results={list.data} filters={filters} onFilters={onFilters} onOpen={onOpen} />
        </View>
      ) : result.data ? (
        <OneWork key={open} d={result.data} onBack={onBack} onCheck={onCheck} onSet={onSet} />
      ) : (
        <Waiting reading={result} label="Loading the results" onBack={onBack} />
      )}
    </>
  );
}

const st = StyleSheet.create({
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: Space.md, minHeight: 62, paddingHorizontal: Space.sm, paddingVertical: Space.xs },
  block: { gap: Space.xs, paddingVertical: Space.sm },
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.sm },
  grow: { flex: 1, minWidth: 0 },
  last: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Space.sm },
  head: { minHeight: 40, borderRadius: Radii.control, backgroundColor: Maple.blueSelected },
  headText: { ...TypeScale.meta, fontWeight: '700', color: Maple.navy },
  ruled: { borderTopWidth: 1, borderTopColor: Maple.border },
  hover: { backgroundColor: Maple.blueSoft },
  doubted: { backgroundColor: `${Maple.warningSoft}80` },
  // The tint reaches past the words on a phone, where the rows have no room at their sides.
  doubtedBlock: { marginHorizontal: -Space.xs, paddingHorizontal: Space.xs, borderRadius: Radii.control },
  wWork: { flex: 1, minWidth: 0 },
  wMarked: { width: 118 },
  wNumber: { width: 22 },
  wQuestion: { flex: 1, minWidth: 0, gap: 2 },
  wScore: { width: 176 },
  wBand: { width: 178 },
  title: { ...TypeScale.label, fontWeight: '700', color: Maple.navy },
  under: { ...TypeScale.meta, color: Maple.secondary },
  cell: { ...TypeScale.bodySecondary, color: Maple.body },
  percent: { ...TypeScale.label, fontWeight: '700', color: Maple.navy, fontVariant: ['tabular-nums'] },
  wLink: { width: 92 },
  link: { width: 92, minHeight: 32, justifyContent: 'center', borderRadius: Radii.control },
  linkText: { ...TypeScale.label, fontWeight: '600', color: Maple.blue },
  heading: { gap: Space.xxs },
  back: { alignSelf: 'flex-start', minHeight: 32, justifyContent: 'center', borderRadius: Radii.control },
  workTitle: { ...TypeScale.sectionTitle, color: Maple.navy },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  note: { ...TypeScale.bodySecondary, padding: Space.sm, borderRadius: Radii.control, color: Maple.body, backgroundColor: Maple.canvas },
  warn: { gap: Space.sm, padding: Space.md, borderRadius: Radii.controlLarge, backgroundColor: Maple.warningSoft },
  warnWide: { flexDirection: 'row', alignItems: 'center' },
  warnWords: { flex: 1, minWidth: 0 },
  warnTitle: { ...TypeScale.label, fontWeight: '700', color: Maple.warningText },
  warnText: { ...TypeScale.bodySecondary, color: Maple.warningText },
  warnButtons: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  person: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 42, paddingHorizontal: Space.xxs },
  more: { alignSelf: 'flex-start', minHeight: 32, justifyContent: 'center', borderRadius: Radii.control },
  asked: { ...TypeScale.body, color: Maple.navy },
  guide: { gap: Space.xxs, padding: Space.sm, borderRadius: Radii.control, backgroundColor: Maple.canvas },
  guideLabel: { ...TypeScale.meta, fontWeight: '700', color: Maple.navy },
});
