/**
 * One piece of work's results where it is marked: each question or criterion with what Maple suggests, who needs support or
 * more, and what was set since. Assessment is the daily work itself, so this has no screen of its own (Edwin, 2 January
 * 2027). Who was not marked is left out of every figure and said so. Nothing here changes a mark.
 */
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button, Card, PageColumns, Tap, useShell } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { viewedProgressHref } from '@/features/learner/progress/ViewedProgressScreen';
import { Drawer } from '@/features/teacher/marking/marking-parts';
import { toast } from '@/lib/toast';

import { BandPill, FilterBox, Head, ScoreBar, TABLE_ROW, Tile } from './parts';
import { byLevel, classChoices, doubtWords, type Learner, learnersBy, markedLine, needSupport, partWords, percentWords, type Purpose, type Question, questionWords, readyForMore, type WorkResult } from './results-data';
import type { Support } from './support-data';
import { SupportLines } from './SupportLines';

/** The learners the side cards name before "See all". */
const RAIL_ROWS = 3;
const CLASS_LEAST = 5;
/** Edwin, 2 January 2027: the bands are Maple's, and a school's own pass mark and grades stand beside them. */
const OWN_RULES = 'These suggestions follow Maple’s own rules, not NCDC or UNEB rules. They change no mark, and your school’s pass mark and grades stay as they are.';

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

function LearnersBox({ d, title, subtitle, rows, onClose }: { d: WorkResult; title: string; subtitle?: string; rows: readonly { learner: Learner; percent: number | null }[]; onClose: () => void }) {
  return (
    <Drawer visible title={title} subtitle={subtitle} onClose={onClose}>
      <View>
        {rows.map(({ learner, percent }, i) => (
          <Tap
            key={learner.id}
            label={`${learner.name}, ${partWords(d, percent)}. Opens their progress`}
            onPress={() => {
              onClose();
              router.push(viewedProgressHref(learner.id, learner.name));
            }}
            style={[st.person, i > 0 && st.ruled]}
            hoverStyle={st.hover}>
            <Text style={[st.cell, st.grow]}>{learner.name}</Text>
            <Text style={percent === null ? st.under : st.percent}>{partWords(d, percent)}</Text>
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

interface ViewProps {
  readonly d: WorkResult;
  /** The class these are for, '' for every one it was for. */
  readonly group: string;
  readonly onGroup: (group: string) => void;
  /** What has been set on it since. */
  readonly support: readonly Support[];
  readonly back: string;
  readonly onBack: () => void;
  readonly onCheck: (question: string, fine: boolean) => Promise<void>;
  readonly onSet: (purpose: Purpose) => void;
}

export function WorkResultView({ d, group, onGroup, support, back, onBack, onCheck, onSet }: ViewProps) {
  const { wide } = useShell();
  const [box, setBox] = useState<Box | null>(null);
  const s = d.summary;
  const level = byLevel(d);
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
    { label: wide ? 'Ready for more' : 'Ready', value: s.ready },
    ...(wide && s.outcomes > 0 ? [{ label: 'Outcomes to reteach', value: `${s.reteach} of ${s.outcomes}` }] : []),
  ];
  // On a phone it comes after who needs support and the button that sets it.
  const since = support.length > 0 ? (
    <Card title="What you set since" subtitle="On the topics and outcomes of this work.">
      <SupportLines lines={support} />
    </Card>
  ) : null;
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
              <Text style={st.under}>{level ? 'This work is judged by level. See learners says who has not shown each part yet.' : s.marked === 0 ? 'Nobody is marked on this yet.' : 'Nobody marked is below half, or ready for harder work yet.'}</Text>
              <Button label="Set support" variant="secondary" block onPress={() => onSet('support')} />
            </Card>
          ) : null}
          {wide ? null : since}
        </>
      }>
      <Card>
        <View style={st.heading}>
          <Tap label={back} onPress={onBack} style={st.back} hoverStyle={st.hover}>
            <Text style={st.linkText}>{back}</Text>
          </Tap>
          <Text style={st.workTitle} accessibilityRole="header" aria-level={2}>
            {d.title}
          </Text>
          <Text style={st.under}>{markedLine(d)}</Text>
        </View>
        {d.classes.length > 1 ? (
          <View style={st.classes}>
            <FilterBox label="Class" choices={classChoices(d)} chosen={group} onPick={onGroup} />
          </View>
        ) : null}
        {level ? null : (
          <View style={st.tiles}>
            {tiles.map((t) => (
              <Tile key={t.label} label={t.label} value={t.value} wide={wide} />
            ))}
          </View>
        )}
        {s.marked > 0 && s.marked < CLASS_LEAST ? <Text style={st.note}>Fewer than five are marked, so Maple suggests nothing for the class yet. Each learner’s own result still shows.</Text> : null}
        {d.questions.length === 0 ? (
          <Text style={st.note}>This work was marked as a whole, not question by question. Press Set support to choose what to study.</Text>
        ) : (
          <View role={wide ? 'table' : undefined} accessibilityLabel={wide ? 'Each question' : undefined}>
            {wide ? <Head table cells={[{ words: 'Q', style: st.wNumber }, { words: d.rubric ? 'What it was marked on' : 'Topic and outcome', style: st.wQuestion }, { words: level ? 'Showed it' : d.rubric ? 'Marks got' : 'Got it right', style: st.wScore }, { words: 'Maple suggests', style: st.wBand }, { words: 'Learners', style: st.wLink }]} /> : null}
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
        {s.marked > 0 ? <Text style={st.under}>{OWN_RULES}</Text> : null}
      </Card>
      {wide ? since : null}
      {box?.kind === 'question' && inBox ? <QuestionBox q={inBox} d={d} onFine={(fine) => void check(inBox.key, fine)} onClose={close} /> : null}
      {box?.kind === 'learners' && inBox ? <LearnersBox d={d} title={d.rubric ? inBox.name : `Question ${inBox.number}`} subtitle={d.rubric ? undefined : questionWords(inBox, d).title} rows={learnersBy(d, inBox.key)} onClose={close} /> : null}
      {box?.kind === 'support' ? <LearnersBox d={d} title="Who needs support" rows={named(low)} onClose={close} /> : null}
      {box?.kind === 'ready' ? <LearnersBox d={d} title="Who is ready for more" rows={named(ready)} onClose={close} /> : null}
    </PageColumns>
  );
}

const st = StyleSheet.create({
  row: TABLE_ROW,
  block: { gap: Space.xs, paddingVertical: Space.sm },
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.sm },
  grow: { flex: 1, minWidth: 0 },
  ruled: { borderTopWidth: 1, borderTopColor: Maple.border },
  hover: { backgroundColor: Maple.blueSoft },
  doubted: { backgroundColor: `${Maple.warningSoft}80` },
  // The tint reaches past the words on a phone, where the rows have no room at their sides.
  doubtedBlock: { marginHorizontal: -Space.xs, paddingHorizontal: Space.xs, borderRadius: Radii.control },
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
  classes: { flexDirection: 'row' },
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
