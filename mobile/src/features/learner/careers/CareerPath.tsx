import { type Href, router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, EmptyState, Loading } from '@/components/ui';
import { L } from '@/features/learner/frame/LightFrame';
import { useAccess } from '@/lib/access/access-context';
import type { IconName } from '@/lib/icons';
import { mockData } from '@/lib/mock';
import { toast } from '@/lib/toast';

import { careerStages, matchCareers, subjectFit } from './careers';
import { Btn, cs, FitPill, BRAND_SOFT, Panel, BRAND_BLUE, shortDate } from './CareerParts';
import { useLiveCompass } from './live-compass';
import { sourceHref } from './plan-steps';
import { StepSheet } from './PlanStepsSheet';
import { withPreferences } from './profile';
import { addAction, type CareerAction, seedSaves, type StepSource, toggleAction, useCareerSaves } from './saved';
import { type CC, type CompassKeeper, useKeep } from './useCompass';
import { Maple } from '@/constants/maple';

/**
 * Adds a step to the learner's career path (shared by My Plan, Career Compass, events and counseling), with what it is
 * for. The same words for another program are another step; the same step again is not added twice.
 */
export function addCareerStep(existing: readonly Pick<CareerAction, 'text' | 'source'>[], text: string, due: string, source?: StepSource): void {
  if (existing.some((a) => a.text === text && a.source?.kind === source?.kind && a.source?.id === source?.id)) return toast('Already in My Plan');
  addAction({ id: `a-${Date.now()}`, text, due, done: false, ...(source ? { source } : {}) });
  toast('Added to your career path in My Plan');
}

/** My Plan's Career Path tab: the career goal built into the learning plan, its four stages, and the career steps. */
export function CareerPathPanel({ phone }: { phone: boolean }) {
  const cc = useMemo(() => mockData()?.learner.careerCompass ?? null, []);
  return cc ? <CareerPath cc={cc} phone={phone} /> : <LiveCareerPath phone={phone} />;
}

/** A real build: the careers Maple writes, and the learner's own saved careers and steps, each change saved. */
function LiveCareerPath({ phone }: { phone: boolean }) {
  const live = useLiveCompass();
  if (live.state === 'loading') return <Loading label="Loading your career path" />;
  if (live.state === 'failed') {
    return <EmptyState icon="alert" title="Your career path didn’t load" body="Check your connection and try again." action={<Button label="Try again" variant="secondary" onPress={live.retry} />} />;
  }
  if (!live.cc.careers.length) return <EmptyState icon="map" title="No careers yet" body="Maple hasn’t added careers to explore yet." />;
  return <CareerPath cc={live.cc} phone={phone} keeper={live.keeper} />;
}

export function CareerPath({ cc, phone, keeper }: { cc: CC; phone: boolean; keeper?: CompassKeeper }) {
  const { hasFeature } = useAccess();
  const [goalId, setGoalId] = useState<string | null>(null);
  const [changingId, setChanging] = useState<string | null>(null);
  seedSaves({ ...cc.saved, actions: cc.actions, events: cc.registrations }, keeper?.owner);
  const saves = useCareerSaves();
  useKeep(keeper, { answers: cc.answers, preferences: cc.preferences, viewed: cc.viewed, saves });
  const answered = Object.values(cc.answers).some((picks) => picks.length > 0);
  const goals = cc.careers.filter((c) => saves.careers.includes(c.id));
  const goal = goals.find((g) => g.id === goalId) ?? goals[0] ?? matchCareers(cc.careers, withPreferences(cc.answers, cc.preferences))[0].career;
  const programs = cc.programs.filter((p) => goal.programIds.includes(p.id));
  const stages = careerStages(goal, cc.learner.level, programs);
  const changing = saves.actions.find((a) => a.id === changingId);
  const openSource = (from: StepSource) => router.push((hasFeature('careerCompass') ? sourceHref(from) : '/plans?need=premium') as Href);
  const explore = () => router.push((hasFeature('careerCompass') ? '/learn/careers?tab=explorer' : '/plans?need=premium') as Href);
  return (
    <View style={s.stack}>
      <Panel title="My Career Path" sub="Your career goal, built into this plan: the subjects you study now lead to it." right={<Btn small ghost icon="search" label="Explore careers" onPress={explore} />}>
        {goals.length ? (
          <View style={s.chips} accessibilityRole="tablist">
            {goals.map((c) => (
              <Pressable key={c.id} style={[s.goal, c.id === goal.id && s.goalOn]} onPress={() => setGoalId(c.id)} accessibilityRole="tab" accessibilityState={{ selected: c.id === goal.id }}>
                <Icon name={c.icon} size={14} color={c.id === goal.id ? L.white : BRAND_BLUE} />
                <Text style={[s.goalText, c.id === goal.id && s.goalTextOn]}>{c.title}</Text>
              </Pressable>
            ))}
          </View>
        ) : (
          <Text style={cs.small}>{`Save a career to set it as your goal. Showing ${goal.title}${answered ? ', your closest match' : ' until then'}.`}</Text>
        )}
        <View style={[s.road, phone && s.roadP]}>
          {stages.map((st, i) => (
            <View key={st.when} style={[s.stage, !phone && s.stageD]}>
              <View style={s.stageHead}>
                <View style={s.stageNo}>
                  <Text style={s.stageNoText}>{i + 1}</Text>
                </View>
                <Text style={s.stageWhen}>{st.when}</Text>
              </View>
              <Text style={s.stageTitle}>{st.title}</Text>
              <Text style={cs.small}>{st.body}</Text>
              {i === 0 ? <FitPill fit={subjectFit(goal.essentials, cc.learner.subjects)} /> : null}
            </View>
          ))}
        </View>
        <Text style={cs.small}>{`If plans change: ${goal.related.join(', ')} use many of the same subjects.`}</Text>
      </Panel>
      <Panel title="Career steps" sub="Tick a step when it’s done. Steps from counseling sessions, events and applications land here too.">
        {saves.actions.length ? (
          saves.actions.map((a) => (
            <View key={a.id} style={s.action}>
              <Pressable style={s.tick} onPress={() => toggleAction(a.id)} accessibilityRole="checkbox" accessibilityState={{ checked: a.done }}>
                <View style={[s.box, a.done && s.boxOn]}>{a.done ? <Icon name="tick" size={13} color={L.white} /> : null}</View>
                {/* On a phone the day goes under the words, which need the width. */}
                <View style={[s.flex, !phone && s.beside]}>
                  <Text style={[cs.body, !phone && s.flex, a.done && s.doneText]}>{a.text}</Text>
                  <Text style={cs.small}>{shortDate(a.due)}</Text>
                </View>
              </Pressable>
              {a.source ? <IconBtn icon="map" label={`Open ${a.text} in Career Compass`} onPress={() => openSource(a.source!)} /> : null}
              <IconBtn icon="edit" label={`Change ${a.text}`} onPress={() => setChanging(a.id)} />
            </View>
          ))
        ) : (
          <Text style={cs.small}>No career steps yet.</Text>
        )}
        <View style={s.chips}>
          {programs.slice(0, 2).map((p) => (
            <Btn key={p.id} small ghost icon="plus" label={`Check entry for the ${p.award === 'Bachelor' ? 'degree' : p.award.toLowerCase()}`} onPress={() => addCareerStep(saves.actions, `Check entry requirements: ${p.title}`, p.deadline, { kind: 'program', id: p.id })} />
          ))}
        </View>
      </Panel>
      {changing ? <StepSheet step={changing} onClose={() => setChanging(null)} /> : null}
    </View>
  );
}

function IconBtn({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return (
    <Pressable style={s.iconBtn} onPress={onPress} hitSlop={4} accessibilityRole="button" accessibilityLabel={label}>
      <Icon name={icon} size={16} color={BRAND_BLUE} />
    </Pressable>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  stack: { gap: 16 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  goal: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, backgroundColor: BRAND_SOFT },
  goalOn: { backgroundColor: BRAND_BLUE },
  goalText: { fontSize: 13, fontWeight: '600', color: BRAND_BLUE },
  goalTextOn: { color: L.white },
  road: { flexDirection: 'row', gap: 12 },
  roadP: { flexDirection: 'column' },
  stage: { gap: 6, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.blueSoft },
  stageD: { flex: 1 },
  stageHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stageNo: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: BRAND_BLUE },
  stageNoText: { fontSize: 12, fontWeight: '700', color: L.white },
  stageWhen: { fontSize: 12, fontWeight: '700', color: BRAND_BLUE, textTransform: 'uppercase' },
  stageTitle: { fontSize: 14.5, fontWeight: '700', color: L.navy },
  action: { flexDirection: 'row', alignItems: 'center', gap: 4, borderBottomWidth: 1, borderBottomColor: Maple.border },
  tick: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  beside: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 10 },
  box: { width: 20, height: 20, alignItems: 'center', justifyContent: 'center', borderRadius: 6, borderWidth: 1.5, borderColor: Maple.blueLine },
  boxOn: { borderColor: Maple.successText, backgroundColor: Maple.successText },
  doneText: { color: L.muted, textDecorationLine: 'line-through' },
});
