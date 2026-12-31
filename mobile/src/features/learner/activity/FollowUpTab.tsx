/**
 * Follow-up: the short improvement plan the marked work led to, extra help, and beside them the original score with
 * what is still to be shown. A resource the learner finishes is ticked here; the skill's level moves only on
 * assessed work.
 */
import { router } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { Tap } from '@/components/ui';
import { ControlHeight, Maple, Radii, Space, TypeScale } from '@/constants/maple';

import { type FollowUp, levelTone, planCount, type PlanItem, scoreOf } from './activity-page';
import { ui } from './page-style';
import { Chip, PageButton, PageCard, Ring, TextBox, useNarrow } from './parts';
import type { ActivityPageState } from './useActivityPage';

const open = (href: string) => (href.startsWith('/') ? router.push(href as never) : void Linking.openURL(href));

function Tile({ item }: { item: Pick<PlanItem, 'icon' | 'thumb'> }) {
  return (
    <View style={styles.thumbSide}>
      {item.thumb ? (
        <Image source={item.thumb} decorative style={styles.thumb} contentFit="cover" />
      ) : (
        <View style={styles.tile}>
          <Icon name={item.icon} size={30} color={Maple.blue} />
        </View>
      )}
    </View>
  );
}

function Row({ item, onOpen }: { item: PlanItem; onOpen: (item: PlanItem) => void }) {
  const next = item.state === 'next';
  const narrow = useNarrow();
  return (
    <View style={[styles.item, next && styles.itemNext]}>
      <Tile item={item} />
      {narrow ? null : <View style={styles.itemRule} />}
      <View style={[ui.grow, ui.stackTight, styles.itemText]}>
        <View style={ui.wrap}>
          <Text style={ui.label}>{item.title}</Text>
          {next ? <Chip label="Up next" tone="info" /> : null}
        </View>
        <Text style={ui.quiet}>{item.meta}</Text>
        {item.note ? <Text style={ui.text}>{item.note}</Text> : null}
      </View>
      {item.state === 'completed' ? (
        <View style={[ui.chip, styles.done]}>
          <Icon name="tick" size={16} color={Maple.successText} strokeWidth={3} />
          <Text style={[ui.chipText, styles.doneText]}>Completed</Text>
        </View>
      ) : item.state === 'locked' ? (
        <View style={ui.row}>
          <Icon name="lock" size={16} color={Maple.secondary} />
          <Text style={ui.quiet}>{item.lockedText}</Text>
        </View>
      ) : (
        <PageButton label={item.action || 'Open'} forward look={next ? 'main' : 'quiet'} disabled={!item.href} onPress={() => onOpen(item)} />
      )}
    </View>
  );
}

/** "I can't access a resource": tell the teacher which one and why, so another way can be found. */
function CannotAccess({ s, titles }: { s: ActivityPageState; titles: readonly string[] }) {
  const report = s.actions.reportResource;
  const [openForm, setOpenForm] = useState(false);
  const [which, setWhich] = useState(titles[0] ?? '');
  const [why, setWhy] = useState('');
  const [sent, setSent] = useState(false);
  const [failed, setFailed] = useState('');
  if (!report) return null;
  const send = async () => {
    setFailed('');
    try {
      await report(which, why.trim());
      setSent(true);
      setOpenForm(false);
    } catch (e) {
      setFailed(e instanceof Error && e.message ? e.message : 'Not sent. Check your connection and try again.');
    }
  };
  return (
    <View style={ui.stack}>
      {sent ? (
        <View style={ui.row} accessibilityLiveRegion="polite">
          <Icon name="check" size={18} color={Maple.success} />
          <Text style={[ui.text, ui.grow]}>Your teacher has been told. They will find you another way to study this.</Text>
        </View>
      ) : null}
      {openForm ? (
        <View style={ui.stack}>
          <View style={ui.stackTight} accessibilityRole="radiogroup" accessibilityLabel="Which resource?">
            <Text style={ui.label}>Which resource?</Text>
            <View style={ui.wrap}>
              {titles.map((t) => (
                <Tap key={t} role="radio" checked={which === t} onPress={() => setWhich(t)} label={t} style={[styles.pick, which === t && styles.pickOn]}>
                  <Text style={which === t ? ui.strong : ui.text}>{t}</Text>
                </Tap>
              ))}
            </View>
          </View>
          <TextBox label="What happens when you try?" placeholder="For example: the video does not play on my phone..." tall value={why} onChangeText={setWhy} />
          {failed ? <Text style={ui.error}>{failed}</Text> : null}
          <View style={ui.wrap}>
            <PageButton label="Tell my teacher" disabled={!which} onPress={send} />
            <PageButton label="Cancel" look="quiet" onPress={() => setOpenForm(false)} />
          </View>
        </View>
      ) : (
        <View style={styles.start}>
          <PageButton label="I can’t access a resource" icon="help" look="quiet" onPress={() => setOpenForm(true)} />
        </View>
      )}
    </View>
  );
}

export function FollowUpTab({ s, plan }: { s: ActivityPageState; plan: FollowUp }) {
  const count = planCount(plan.items);
  const narrow = useNarrow();
  const openItem = (item: PlanItem) => {
    if (item.study) s.actions.openedStudy(item.study);
    open(item.href);
  };
  // A plan with no extra help keeps the way to say a resource will not open, under what the teacher set.
  const set = plan.items.filter((i) => i.study).map((i) => i.title);
  return (
    <>
      <PageCard title="Your improvement plan" icon="target" wide aside={<Text style={ui.text}>{`${count.done} of ${count.total} complete`}</Text>}>
        <View style={styles.bar} accessibilityRole="progressbar" accessibilityLabel="Your improvement plan" accessibilityValue={{ min: 0, max: count.total, now: count.done }}>
          <View style={[styles.barFill, { width: `${count.percent}%` }]} />
        </View>
        {plan.focus ? <Text style={styles.focus}>{plan.focus}</Text> : null}
        <View style={styles.box}>
          {plan.items.map((item, i) => (
            <View key={item.id} style={i > 0 ? ui.line : null}>
              <Row item={item} onOpen={openItem} />
            </View>
          ))}
        </View>
        {plan.extras.length === 0 && set.length > 0 ? <CannotAccess s={s} titles={set} /> : null}
      </PageCard>
      {plan.extras.length > 0 ? (
        <PageCard title="Extra help" icon="book" wide beside={<Chip label="Optional" tone="neutral" />}>
          <View style={styles.box}>
            {plan.extras.map((extra, i) => (
              <Tap key={extra.id} onPress={() => open(extra.href)} disabled={!extra.href} label={`Open ${extra.title}`} role="link" style={[styles.item, i > 0 && ui.line]} hoverStyle={styles.extraHover}>
                <View style={narrow ? styles.thumbNarrow : styles.thumbSide}>{extra.thumb ? <Image source={extra.thumb} decorative style={narrow ? styles.thumbSmall : styles.thumb} contentFit="contain" /> : null}</View>
                {narrow ? null : <View style={styles.itemRule} />}
                <View style={[ui.grow, ui.stackTight]}>
                  <Text style={ui.label}>{extra.title}</Text>
                  <Text style={ui.quiet}>{extra.meta}</Text>
                </View>
                <Icon name="chevronRight" size={20} color={Maple.navy} />
              </Tap>
            ))}
          </View>
          <CannotAccess s={s} titles={[...plan.items.map((i) => i.title), ...plan.extras.map((e) => e.title)]} />
        </PageCard>
      ) : null}
    </>
  );
}

export function FollowUpSide({ s, plan, teacher, squad }: { s: ActivityPageState; plan: FollowUp; teacher: ReactNode; squad: ReactNode }) {
  const total = s.view.results ? scoreOf(s.view.results) : null;
  return (
    <>
      <PageCard title="Your progress" icon="barsUp">
        {total ? (
          <View style={[ui.row, styles.progress]}>
            <Ring percent={total.percent} size={RING} line={RING_LINE} color={Maple.success} says={`${total.percent} percent`} />
            <View style={styles.itemRule} />
            <View style={ui.stackTight}>
              <Text style={styles.score}>{`${total.score}/${total.max}`}</Text>
              <Text style={ui.text}>Original score</Text>
            </View>
          </View>
        ) : null}
        <View>
          <View style={[ui.between, ui.line, styles.fact]}>
            <Text style={ui.text}>Independent check</Text>
            <Chip label={plan.independentCheck} tone={plan.independentCheck === 'Pending' ? 'neutral' : 'good'} />
          </View>
          {plan.skill ? (
            <View style={[ui.between, ui.line, styles.fact]}>
              <Text style={ui.text}>{plan.skill.name}</Text>
              <Chip label={plan.skill.level} tone={levelTone(plan.skill.level)} />
            </View>
          ) : null}
        </View>
        <Tap onPress={() => router.push('/learn/progress')} label="View Skill Tree" role="link" style={styles.tree}>
          <Icon name="network" size={20} color={Maple.blueText} />
          <Text style={ui.link}>View Skill Tree</Text>
          <Icon name="arrowRight" size={16} color={Maple.blueText} />
        </Tap>
      </PageCard>
      {teacher}
      {squad}
    </>
  );
}

const THUMB_SIDE = 132;
const BAR = 8;
const RING = 96;
const RING_LINE = 10;

const styles = StyleSheet.create({
  bar: { height: BAR, borderRadius: BAR / 2, backgroundColor: Maple.blueSelected, overflow: 'hidden' },
  barFill: { height: BAR, borderRadius: BAR / 2, backgroundColor: Maple.success },
  focus: { ...TypeScale.body, color: Maple.navy },
  box: { borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.controlLarge, overflow: 'hidden' },
  item: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Space.md, paddingVertical: Space.sm, paddingHorizontal: Space.md },
  itemNext: { backgroundColor: Maple.blueSoft },
  itemRule: { width: 1, alignSelf: 'stretch', backgroundColor: Maple.border },
  itemText: { flexBasis: 200 },
  thumbSide: { width: THUMB_SIDE, alignItems: 'center' },
  thumbNarrow: { width: 84, alignItems: 'center' },
  thumbSmall: { width: 84, height: 48, borderRadius: Radii.control },
  thumb: { width: THUMB_SIDE, height: 64, borderRadius: Radii.control },
  tile: { width: 72, height: 56, borderRadius: Radii.controlLarge, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: Maple.blueLine, backgroundColor: Maple.surface },
  done: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs, backgroundColor: Maple.successSoft },
  doneText: { color: Maple.successText },
  extraHover: { backgroundColor: Maple.blueSoft },
  start: { alignItems: 'flex-start' },
  pick: { paddingHorizontal: Space.sm, minHeight: ControlHeight.compact, justifyContent: 'center', borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  pickOn: { borderColor: Maple.blue, backgroundColor: Maple.blueSelected },
  progress: { gap: Space.lg, justifyContent: 'center' },
  score: { ...TypeScale.kpi, color: Maple.navy },
  fact: { paddingVertical: Space.sm },
  tree: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, alignSelf: 'flex-start', minHeight: ControlHeight.compact },
});
