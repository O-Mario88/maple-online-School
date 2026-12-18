import { Image } from '@/components/picture';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { Icon } from '@/components/icon';
import { leafLabel, leafNameLines, leafState, type Leaf, type MapState, type Topic, topicState } from '@/lib/progress';
import type { IconName } from '@/lib/icons';

import type { ProgressState } from './useProgress';
import { Maple } from '@/constants/maple';
import { Palette } from '@/constants/palette';

const NAVY = Maple.navy;
const BODY = Maple.body;
const LINE = Maple.blue;
const DASH = Palette.blue400;

/**
 * The six-band mastery scale (lib/progress): green to red by percentage, grey not started or locked. Each state has
 * its own icon, and every node shows its percentage, so colour is never the only signal.
 */
export const TONE: Record<MapState, { fill: string; border: string; dot: string; halo: string; text: string; icon: IconName; label: string }> = {
  mastered: { fill: Maple.successSoft, border: Maple.success, dot: Maple.success, halo: Palette.green300, text: Maple.successText, icon: 'star', label: 'Mastered' },
  almost: { fill: Palette.lime100, border: Palette.lime600, dot: Palette.lime800, halo: Palette.green200e, text: Palette.green950c, icon: 'arrowUp', label: 'Almost There' },
  developing: { fill: Maple.warningSoft, border: Palette.amber400b, dot: Maple.warning, halo: Palette.amber300d, text: Maple.warningText, icon: 'sparkle', label: 'Developing' },
  review: { fill: Palette.orange100, border: Palette.orange400, dot: Palette.orange600, halo: Palette.orange200, text: Palette.orange700, icon: 'restart', label: 'Needs Review' },
  struggling: { fill: Maple.errorSoft, border: Palette.red400b, dot: Maple.error, halo: Palette.red200, text: Maple.errorText, icon: 'alert', label: 'Struggling' },
  notStarted: { fill: Maple.disabledSurface, border: Maple.borderStrong, dot: Maple.secondary, halo: Maple.disabledBorder, text: Maple.secondary, icon: 'clock', label: 'Not Started' },
  locked: { fill: Maple.disabledSurface, border: Maple.borderStrong, dot: Maple.secondary, halo: Maple.disabledBorder, text: Maple.secondary, icon: 'lock', label: 'Locked' },
};

/** The legend's six entries: the five bands, then not started and locked together in grey. */
const LEGEND: readonly { state: MapState; label: string; short: string }[] = [
  { state: 'mastered', label: 'Mastered 95–100%', short: 'Mastered' },
  { state: 'almost', label: 'Almost There 70–94%', short: 'Almost' },
  { state: 'developing', label: 'Developing 50–69%', short: 'Developing' },
  { state: 'review', label: 'Needs Review 30–49%', short: 'Review' },
  { state: 'struggling', label: 'Struggling 0–29%', short: 'Struggling' },
  { state: 'locked', label: 'Not Started / Locked', short: 'Not started' },
];

/** A node's percentage as it reads on the tree: a dash before any work. */
export const pctText = (percent: number | null) => (percent == null ? '–' : `${Math.round(percent)}%`);

type Box = { x: number; y: number; w: number; h: number };
const BASE_W = 663;
const Y0 = 136;
/** The canvas ends where the dashed lines' arrows meet the feedback card below it. */
const BASE_H = 450;
/** Reference proportions kept exported for tests/callers. */
export const TREE_CARD = { w: BASE_W, h: 672 };
const ROOT: Box = { x: 253, y: 145, w: 170, h: 64 };
const TOPICS: readonly (Box & { arrow: number })[] = [
  { x: 17, y: 266, w: 150, h: 63, arrow: 93 },
  { x: 199, y: 266, w: 135, h: 63, arrow: 258 },
  { x: 358, y: 266, w: 133, h: 63, arrow: 422 },
  { x: 514, y: 266, w: 136, h: 63, arrow: 578 },
];
const LEAVES: readonly (readonly Box[])[] = [
  [
    { x: 12, y: 372, w: 84, h: 51 },
    { x: 105, y: 372, w: 84, h: 51 },
    { x: 12, y: 443, w: 84, h: 58 },
    { x: 102, y: 443, w: 89, h: 58 },
  ],
  [
    { x: 199, y: 372, w: 97, h: 67 },
    { x: 300, y: 388, w: 97, h: 56 },
  ],
  [],
  [
    { x: 455, y: 372, w: 108, h: 54 },
    { x: 568, y: 372, w: 84, h: 54 },
    { x: 455, y: 454, w: 93, h: 53 },
    { x: 558, y: 454, w: 94, h: 53 },
  ],
];

const arrowDown = (x: number, y: number) => `M${x - 4},${y - 6} L${x + 4},${y - 6} L${x},${y} Z`;
const arrowUp = (x: number, y: number) => `M${x - 4},${y + 6} L${x + 4},${y + 6} L${x},${y} Z`;
/** A rounded elbow: down from (x1,y1) to the rail at yr, across, then down to (x2,y2). */
const elbow = (x1: number, y1: number, yr: number, x2: number, y2: number, r = 9) => {
  if (Math.abs(x2 - x1) < 1) return `M${x1},${y1} V${y2}`;
  const d = x2 > x1 ? 1 : -1;
  return `M${x1},${y1} V${yr - r} Q${x1},${yr} ${x1 + d * r},${yr} H${x2 - d * r} Q${x2},${yr} ${x2},${yr + r} V${y2}`;
};

function Connectors({ s, sx, sy, width, height }: { s: ProgressState; sx: number; sy: number; width: number; height: number }) {
  const px = (x: number) => Math.round(x * sx * 10) / 10;
  const py = (y: number) => Math.round((y - Y0) * sy * 10) / 10;
  const t = s.tree.topics;
  const has = (ti: number, li: number) => (t[ti]?.leaves.length ?? 0) > li;
  const solid: string[] = [];
  const dashed: string[] = [];
  const heads: { d: string; color: string }[] = [];
  const rootX = ROOT.x + ROOT.w / 2;
  t.forEach((_, i) => {
    solid.push(elbow(px(rootX), py(ROOT.y + ROOT.h), py(235), px(TOPICS[i].arrow), py(262)));
    heads.push({ d: arrowDown(px(TOPICS[i].arrow), py(266)), color: LINE });
  });
  // First branch: a fork to its first two skills, and a line down each column.
  if (has(0, 0)) {
    [52, 145].forEach((x, i) => {
      if (!has(0, i)) return;
      solid.push(elbow(px(TOPICS[0].arrow), py(329), py(353), px(x), py(368)));
      heads.push({ d: arrowDown(px(x), py(372)), color: LINE });
      if (has(0, i + 2)) {
        solid.push(`M${px(x)},${py(423)} V${py(439)}`);
        heads.push({ d: arrowDown(px(x), py(443)), color: LINE });
      }
    });
  }
  // Second branch: its first skill points up into it; the next unlocks after it.
  if (has(1, 0)) {
    solid.push(`M${px(258)},${py(372)} V${py(335)}`);
    heads.push({ d: arrowUp(px(258), py(330)), color: TONE[topicState(s.tree, t[1].id)].dot });
    if (has(1, 1)) {
      dashed.push(`M${px(262)},${py(346)} Q${px(262)},${py(352)} ${px(270)},${py(352)} H${px(328)} Q${px(336)},${py(352)} ${px(336)},${py(360)} V${py(382)}`);
      heads.push({ d: arrowDown(px(336), py(388)), color: DASH });
    }
  }
  // Fourth branch: a fork to its first two skills; the left column continues solid, the right dashed.
  if (has(3, 0)) {
    [509, 612].forEach((x, i) => {
      if (!has(3, i)) return;
      solid.push(elbow(px(TOPICS[3].arrow), py(329), py(353), px(x), py(368)));
      heads.push({ d: arrowDown(px(x), py(372)), color: LINE });
      if (has(3, i + 2)) {
        (i === 0 ? solid : dashed).push(`M${px(x)},${py(426)} V${py(448)}`);
        heads.push({ d: arrowDown(px(x), py(454)), color: i === 0 ? LINE : DASH });
      }
    });
  }
  // The third branch feeds the fourth branch and the feedback card.
  if (t[2]) {
    heads.push({ d: arrowUp(px(423), py(330)), color: TONE[topicState(s.tree, t[2].id)].dot });
    if (has(3, 0)) dashed.push(`M${px(423)},${py(336)} V${py(385)} Q${px(423)},${py(401)} ${px(439)},${py(401)} H${px(453)}`);
    dashed.push(`M${px(423)},${py(336)} V${py(505)} Q${px(423)},${py(535)} ${px(385)},${py(545)} Q${px(342)},${py(556)} ${px(340)},${py(580)}`);
  }
  // Dashed lines down into the feedback card from the bottom of each branch.
  const bottom0 = has(0, 2) ? 501 : 423;
  if (has(0, 0)) dashed.push(`M${px(70)},${py(bottom0)} V${py(515)} Q${px(70)},${py(545)} ${px(120)},${py(548)} H${px(284)} Q${px(306)},${py(550)} ${px(306)},${py(580)}`);
  if (has(0, 1)) dashed.push(`M${px(140)},${py(bottom0)} V${py(512)} Q${px(140)},${py(540)} ${px(175)},${py(546)}`);
  if (has(1, 0)) dashed.push(`M${px(258)},${py(439)} V${py(505)} Q${px(258)},${py(535)} ${px(296)},${py(545)} Q${px(338)},${py(556)} ${px(340)},${py(580)}`);
  if (has(3, 0)) dashed.push(`M${px(has(3, 3) ? 573 : 610)},${py(has(3, 3) ? 507 : 426)} V${py(520)} Q${px(573)},${py(548)} ${px(520)},${py(549)} H${px(398)} Q${px(372)},${py(551)} ${px(372)},${py(580)}`);
  // A first, second or fourth branch with no key skills yet leads straight down into the card.
  [0, 1, 3].forEach((i) => {
    if (!t[i] || has(i, 0)) return;
    const x = TOPICS[i].arrow;
    dashed.push(`M${px(x)},${py(336)} V${py(520)} C${px(x)},${py(560)} ${px(340)},${py(550)} ${px(340)},${py(580)}`);
  });
  if (t.length === 0) {
    // A subject with no branches yet: the root leads straight to the feedback card.
    dashed.push(`M${px(rootX)},${py(ROOT.y + ROOT.h)} V${py(580)}`);
    heads.push({ d: arrowDown(px(rootX), py(586)), color: DASH });
  } else {
    [306, 340, 372].forEach((x) => heads.push({ d: arrowDown(px(x), py(586)), color: DASH }));
  }
  return (
    <Svg style={StyleSheet.absoluteFill} width={width} height={height} pointerEvents="none">
      {solid.map((d, i) => (
        <Path key={`s${i}`} d={d} stroke={LINE} strokeWidth={1.8} fill="none" />
      ))}
      {dashed.map((d, i) => (
        <Path key={`d${i}`} d={d} stroke={DASH} strokeWidth={1.5} strokeDasharray="4 4" fill="none" />
      ))}
      {heads.map((h, i) => (
        <Path key={`h${i}`} d={h.d} fill={h.color} />
      ))}
    </Svg>
  );
}

function Badge({ state, size }: { state: MapState; size: number }) {
  const t = TONE[state];
  return (
    <View style={[styles.badge, { width: size, height: size, borderRadius: size / 2, backgroundColor: t.dot, borderColor: t.halo, borderWidth: size > 24 ? 3 : 2 }]}>
      <Icon name={t.icon} size={size * 0.46} color={Maple.surface} />
    </View>
  );
}

function TopicNode({ s, box, id, name, done, total, percent, roomy = false }: { s: ProgressState; box: Box; id: string; name: string; done: number; total: number; percent: number | null; roomy?: boolean }) {
  const st = topicState(s.tree, id);
  const t = TONE[st];
  return (
    <Pressable
      style={[styles.topic, { left: box.x, top: box.y, width: box.w, height: box.h, backgroundColor: t.fill, borderColor: t.border }, st === 'mastered' && styles.glow]}
      onPress={() => s.pick({ id })}
      accessibilityRole="button"
      accessibilityLabel={`${name}: ${t.label}, ${pctText(percent)}, ${done} of ${total} skills`}>
      <Badge state={st} size={roomy ? 36 : 32} />
      <View style={styles.flex}>
        <Text style={[styles.topicName, roomy && styles.topicNameRoomy]} numberOfLines={2}>
          {name}
        </Text>
        <Text style={[styles.topicCount, roomy && styles.topicCountRoomy]}>
          {`${done} / ${total} skill${total === 1 ? '' : 's'} · `}
          <Text style={[styles.pct, { color: t.text }]}>{pctText(percent)}</Text>
        </Text>
      </View>
      {st === 'mastered' ? (
        <View style={styles.check}>
          <Icon name="check" size={11} color={Maple.surface} />
        </View>
      ) : null}
    </Pressable>
  );
}

function LeafNode({ s, box, topic, leaf, roomy = false }: { s: ProgressState; box: Box; topic: Topic; leaf: Leaf; roomy?: boolean }) {
  const st = leafState(s.tree, topic, leaf);
  const t = TONE[st];
  const icon: IconName = t.icon;
  return (
    <Pressable
      style={[styles.leaf, roomy && styles.leafRoomy, { left: box.x, top: box.y, width: box.w, height: box.h, backgroundColor: t.fill, borderColor: st === 'locked' ? Maple.border : t.border }]}
      onPress={() => s.pick({ id: leaf.id, topic: topic.id })}
      accessibilityRole="button"
      accessibilityLabel={`${leaf.name}: ${t.label}, ${leafLabel(leaf)}`}>
      <View style={[styles.leafDot, roomy && styles.leafDotRoomy, { backgroundColor: t.dot, borderColor: t.halo }]}>
        <Icon name={icon} size={roomy ? 10 : 9} color={Maple.surface} />
      </View>
      <View style={styles.flex}>
        <Text style={[styles.leafName, roomy && styles.leafNameRoomy]} numberOfLines={leafNameLines(leaf)}>
          {leaf.name}
        </Text>
        <Text style={[styles.leafPct, { color: t.text }]} numberOfLines={1}>
          {leafLabel(leaf)}
        </Text>
      </View>
    </Pressable>
  );
}

export function Legend({ inline = false }: { inline?: boolean }) {
  return (
    <View style={[styles.legend, inline && styles.legendInline]}>
      {LEGEND.map((k) => (
        <View key={k.state} style={[styles.legendItem, k.state === 'locked' && !inline && styles.legendLocked]}>
          <View style={[styles.legendDot, { backgroundColor: TONE[k.state].dot, borderColor: TONE[k.state].halo }]} />
          <Text style={styles.legendText}>{inline ? k.short : k.label}</Text>
        </View>
      ))}
    </View>
  );
}

/**
 * Responsive fluid Skill Tree card: header and legend span 100% of the card width, and the
 * vector diagram + topic/skill nodes scale smoothly edge-to-edge with crisp native typography.
 */
export function SkillTreeCard({ s, onExpand, frameless = false }: { s: ProgressState; onExpand?: () => void; frameless?: boolean }) {
  const [menu, setMenu] = useState(false);
  const [measuredW, setMeasuredW] = useState(BASE_W);
  const tree = s.tree;

  const canvasW = Math.max(BASE_W, measuredW);
  const sx = canvasW / BASE_W;
  const sy = Math.min(1.18, Math.max(1, sx * 0.85));
  const canvasH = Math.round(BASE_H * sy);
  const roomy = sx >= 1.15;
  const fit = (b: Box): Box => ({
    x: b.x * sx,
    y: (b.y - Y0) * sy,
    w: b.w * sx,
    h: b.h * sy,
  });

  return (
    <View style={[styles.card, frameless && styles.cardFrameless]}>
      {/* Edge-to-edge header */}
      <View style={styles.headRow}>
        <Image decorative source={s.subject.icon} style={styles.headIcon} contentFit="cover" />
        <View style={styles.headText}>
          <Text style={styles.title}>{`${s.subject.name} Skill Tree`}</Text>
          <Text style={styles.desc}>{`Explore the key skills in ${s.subject.name}. Click on any skill to see practice, or continue learning.`}</Text>
        </View>
        <View style={styles.headActions}>
          <View style={styles.curriculum}>
            <Pressable style={styles.curriculumBtn} onPress={() => setMenu(!menu)} accessibilityRole="button" accessibilityState={{ expanded: menu }} accessibilityLabel={`Curriculum: ${s.curriculum}`}>
              <Text style={styles.curriculumText} numberOfLines={1}>{s.curriculum}</Text>
              <Icon name="chevronDown" size={13} color={NAVY} />
            </Pressable>
            {menu ? (
              <View style={styles.menu}>
                {['Uganda CBC (Lower Secondary)', 'UNEB UCE Syllabus', 'Uganda CBC (Upper Secondary)'].map((c) => (
                  <Pressable
                    key={c}
                    style={styles.menuItem}
                    onPress={() => {
                      s.setCurriculum(c);
                      setMenu(false);
                    }}
                    accessibilityRole="menuitem">
                    <Text style={[styles.menuText, c === s.curriculum && styles.menuOn]}>{c}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
          </View>
          {onExpand ? (
            <Pressable style={styles.expand} onPress={onExpand} accessibilityRole="button" accessibilityLabel="Expand the skill tree">
              <Icon name="expand" size={14} color={NAVY} />
            </Pressable>
          ) : null}
        </View>
      </View>

      {/* Edge-to-edge status legend */}
      <View style={styles.legendBox}>
        <Legend />
      </View>

      {/* Fluid edge-to-edge skill tree canvas, leading down to the feedback card */}
      <View>
        <View
          style={[styles.canvas, { height: canvasH }]}
          onLayout={(e) => {
            const w = Math.floor(e.nativeEvent.layout.width);
            if (w > 0 && Math.abs(w - measuredW) > 2) setMeasuredW(w);
          }}>
          <Connectors s={s} sx={sx} sy={sy} width={canvasW} height={canvasH} />
          <TopicNode s={s} box={fit(ROOT)} id={tree.root.id} name={tree.root.name} done={tree.root.done} total={tree.root.total} percent={tree.root.percent} roomy={roomy} />
          {tree.topics.map((tp, i) => (
            <TopicNode key={tp.id} s={s} box={fit(TOPICS[i])} id={tp.id} name={tp.name} done={tp.done} total={tp.total} percent={tp.percent} roomy={roomy} />
          ))}
          {tree.topics.flatMap((tp, i) =>
            tp.leaves.slice(0, LEAVES[i].length).map((l, j) => (
              <LeafNode key={l.id} s={s} box={fit(LEAVES[i][j])} topic={tp} leaf={l} roomy={roomy} />
            )),
          )}
        </View>
        <FeedbackCard s={s} wide />
      </View>
    </View>
  );
}

/**
 * The card the tree leads down to (owner's request, 17 Dec 2026): how the learner is doing in the subject and what
 * to do next. Each next step is coloured like the node it is about, and choosing it picks that node.
 */
export function FeedbackCard({ s, wide = false }: { s: ProgressState; wide?: boolean }) {
  const f = s.subject.feedback;
  return (
    <View style={[styles.feedback, wide && styles.feedbackWide]}>
      <View style={styles.feedbackHead}>
        <View style={styles.feedbackIcon}>
          <Icon name="target" size={16} color={Maple.surface} />
        </View>
        <View style={styles.flex}>
          <Text style={styles.feedbackTitle}>{`${s.readOnly && s.learner ? `${s.learner}'s` : 'Your'} progress in ${s.subject.name}`}</Text>
          <Text style={styles.feedbackSummary}>{f.summary}</Text>
        </View>
      </View>
      {f.recommendations.length ? (
        <View style={styles.feedbackNext}>
          <Text style={styles.feedbackLabel}>What to do next</Text>
          <View style={[styles.feedbackList, wide && styles.feedbackListWide]}>
            {f.recommendations.map((r) => {
              const t = TONE[r.state];
              return (
                <Pressable
                  key={r.id}
                  style={[styles.feedbackRow, wide && styles.flex, { backgroundColor: t.fill, borderColor: t.border }]}
                  onPress={() => s.pick(r.pick)}
                  accessibilityRole="button"
                  accessibilityLabel={`${r.text}. ${r.detail}`}>
                  <View style={[styles.leafDot, styles.pLeafDot, { backgroundColor: t.dot, borderColor: t.halo }]}>
                    <Icon name={t.icon} size={10} color={Maple.surface} />
                  </View>
                  <View style={styles.flex}>
                    <Text style={styles.feedbackText}>{r.text}</Text>
                    <Text style={[styles.feedbackDetail, { color: t.text }]}>{r.detail}</Text>
                  </View>
                  <Icon name="chevronRight" size={14} color={NAVY} />
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}
    </View>
  );
}

/** The phone tree, as the reference phone draws it: root, two branches side by side with their skills, then the next locked branch. */
export function PhoneTree({ s }: { s: ProgressState }) {
  const [a, b, c, d] = s.tree.topics;
  const left = a ? a.leaves.slice(0, 3).map((l) => ({ topic: a, leaf: l })) : [];
  const right = [...(b ? b.leaves.map((l) => ({ topic: b, leaf: l })) : []), ...(a ? a.leaves.slice(3).map((l) => ({ topic: a, leaf: l })) : [])];
  const node = (id: string, name: string, done: number, total: number, percent: number | null, wide = false) => {
    const st = topicState(s.tree, id);
    const t = TONE[st];
    return (
      <Pressable style={[styles.pTopic, wide && styles.pTopicWide, { backgroundColor: t.fill, borderColor: t.border }]} onPress={() => s.pick({ id })} accessibilityRole="button" accessibilityLabel={`${name}: ${t.label}, ${pctText(percent)}, ${done} of ${total} skills`}>
        <Badge state={st} size={30} />
        <View style={styles.flex}>
          <Text style={styles.pTopicName} numberOfLines={2}>
            {name}
          </Text>
          <Text style={styles.pTopicCount}>
            {`${done} / ${total} skill${total === 1 ? '' : 's'} · `}
            <Text style={[styles.pct, { color: t.text }]}>{pctText(percent)}</Text>
          </Text>
        </View>
        {st === 'mastered' ? (
          <View style={styles.pCheck}>
            <Icon name="check" size={10} color={Maple.surface} />
          </View>
        ) : null}
      </Pressable>
    );
  };
  const leaf = (x: { topic: Topic; leaf: Leaf }) => {
    const st = leafState(s.tree, x.topic, x.leaf);
    const t = TONE[st];
    return (
      <View key={x.leaf.id} style={styles.pLeafWrap}>
        <View style={[styles.pStem, st === 'locked' && styles.pStemDashed]} />
        <Pressable style={[styles.pLeaf, { backgroundColor: t.fill, borderColor: st === 'locked' ? Maple.border : t.border }]} onPress={() => s.pick({ id: x.leaf.id, topic: x.topic.id })} accessibilityRole="button" accessibilityLabel={`${x.leaf.name}: ${t.label}, ${leafLabel(x.leaf)}`}>
          <View style={[styles.leafDot, styles.pLeafDot, { backgroundColor: t.dot, borderColor: t.halo }]}>
            <Icon name={t.icon} size={10} color={Maple.surface} />
          </View>
          <View style={styles.flex}>
            <Text style={styles.pLeafName}>{x.leaf.name}</Text>
            <Text style={[styles.pLeafPct, { color: t.text }]}>{leafLabel(x.leaf)}</Text>
          </View>
        </Pressable>
      </View>
    );
  };
  return (
    <View style={styles.pTree}>
      {node(s.tree.root.id, s.tree.root.name, s.tree.root.done, s.tree.root.total, s.tree.root.percent, true)}
      <View style={styles.pFork}>
        <View style={styles.pForkStem} />
        <View style={styles.pForkRail} />
      </View>
      <View style={styles.pCols}>
        <View style={styles.pCol}>
          {a ? node(a.id, a.name, a.done, a.total, a.percent) : null}
          {left.map(leaf)}
        </View>
        <View style={styles.pCol}>
          {b ? node(b.id, b.name, b.done, b.total, b.percent) : null}
          {right.map(leaf)}
        </View>
      </View>
      {d ? (
        <>
          <View style={[styles.pStem, styles.pStemDashed, styles.pStemCentre]} />
          {node(d.id, d.name, d.done, d.total, d.percent, true)}
        </>
      ) : null}
      <View style={styles.pMore}>
        {[c]
          .filter((x) => x != null)
          .map((x) => {
            const st = topicState(s.tree, x.id);
            return (
              <Pressable key={x.id} style={[styles.pChip, { borderColor: TONE[st].border, backgroundColor: TONE[st].fill }]} onPress={() => s.pick({ id: x.id })} accessibilityRole="button">
                <View style={[styles.legendDot, { backgroundColor: TONE[st].dot, borderColor: TONE[st].halo }]} />
                <Text style={styles.pChipText}>{`${x.name} • ${pctText(x.percent)}`}</Text>
              </Pressable>
            );
          })}
      </View>
      <FeedbackCard s={s} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { width: '100%', padding: 14, gap: 12, borderRadius: 12, borderWidth: 1, borderColor: Maple.blueSelected, backgroundColor: Maple.surface },
  cardFrameless: { borderWidth: 0, borderRadius: 0, backgroundColor: 'transparent', padding: 6 },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 12, zIndex: 20 },
  headIcon: { width: 48, height: 48, borderRadius: 10 },
  headText: { flex: 1, minWidth: 0, gap: 2 },
  title: { fontSize: 19, fontWeight: '800', color: NAVY, letterSpacing: -0.3 },
  desc: { fontSize: 12.5, lineHeight: 17, color: Maple.body },
  headActions: { flexDirection: 'row', alignItems: 'center', gap: 8, zIndex: 30 },
  curriculum: { position: 'relative', zIndex: 30 },
  curriculumBtn: { minWidth: 184, height: 32, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: Maple.blueSelected, backgroundColor: Maple.white },
  curriculumText: { fontSize: 12, fontWeight: '600', color: NAVY },
  menu: { position: 'absolute', right: 0, top: 36, minWidth: 230, paddingVertical: 4, borderRadius: 8, borderWidth: 1, borderColor: Maple.blueSelected, backgroundColor: Maple.white, shadowColor: Maple.navy, shadowOpacity: 0.12, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } },
  menuItem: { height: 30, justifyContent: 'center', paddingHorizontal: 12 },
  menuText: { fontSize: 12, color: NAVY },
  menuOn: { fontWeight: '700', color: Maple.blue },
  expand: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center', borderRadius: 8, borderWidth: 1, borderColor: Maple.blueSelected, backgroundColor: Maple.white },
  legendBox: { width: '100%', minHeight: 42, justifyContent: 'center', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10, borderWidth: 1, borderColor: Maple.blueSelected, backgroundColor: Maple.surface },
  legend: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: 8, rowGap: 6 },
  legendInline: { flexWrap: 'wrap', gap: 14 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 2, paddingVertical: 2 },
  legendLocked: { paddingHorizontal: 8, borderRadius: 8, backgroundColor: Maple.canvas },
  legendDot: { width: 12, height: 12, borderRadius: 6, borderWidth: 2.5 },
  legendText: { fontSize: 12, color: Maple.body },
  canvas: { width: '100%', position: 'relative' },
  badge: { alignItems: 'center', justifyContent: 'center' },
  topic: { position: 'absolute', flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, borderRadius: 12, borderWidth: 2 },
  glow: { shadowColor: Maple.success, shadowOpacity: 0.35, shadowRadius: 8, shadowOffset: { width: 0, height: 2 } },
  topicName: { fontSize: 11, lineHeight: 14, fontWeight: '700', color: NAVY, letterSpacing: -0.2 },
  topicNameRoomy: { fontSize: 12.5, lineHeight: 16 },
  topicCount: { marginTop: 2, fontSize: 10.5, color: BODY },
  topicCountRoomy: { fontSize: 11.5 },
  check: { position: 'absolute', right: -6, top: -6, width: 20, height: 20, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: Maple.success, borderWidth: 2, borderColor: Maple.white },
  leaf: { position: 'absolute', flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 8, borderRadius: 10, borderWidth: 1.5 },
  leafRoomy: { gap: 8, paddingHorizontal: 10 },
  leafDot: { width: 17, height: 17, alignItems: 'center', justifyContent: 'center', borderRadius: 9, borderWidth: 2 },
  leafDotRoomy: { width: 20, height: 20, borderRadius: 10 },
  leafName: { flex: 1, fontSize: 10, lineHeight: 13, color: NAVY, letterSpacing: -0.1 },
  leafNameRoomy: { fontSize: 11.5, lineHeight: 14.5, fontWeight: '500' },
  leafPct: { fontSize: 10, lineHeight: 12, fontWeight: '700' },
  pct: { fontWeight: '700' },
  pTree: { alignItems: 'center' },
  pTopic: { width: '100%', minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 10, borderWidth: 2 },
  pTopicWide: { width: '72%' },
  pTopicName: { fontSize: 12, lineHeight: 15, fontWeight: '700', color: NAVY },
  pTopicCount: { marginTop: 2, fontSize: 11.5, color: BODY },
  pCheck: { position: 'absolute', right: -6, top: -6, width: 18, height: 18, alignItems: 'center', justifyContent: 'center', borderRadius: 9, backgroundColor: Maple.success },
  pFork: { width: '50%', alignItems: 'center' },
  pForkStem: { width: 1.5, height: 12, backgroundColor: LINE },
  pForkRail: { alignSelf: 'stretch', height: 12, borderTopWidth: 1.5, borderLeftWidth: 1.5, borderRightWidth: 1.5, borderColor: LINE, borderTopLeftRadius: 8, borderTopRightRadius: 8 },
  pCols: { flexDirection: 'row', gap: 18, width: '100%' },
  pCol: { flex: 1, alignItems: 'center' },
  pLeafWrap: { width: '88%', alignItems: 'center' },
  pStem: { width: 1.5, height: 14, backgroundColor: LINE },
  pStemDashed: { backgroundColor: DASH },
  pStemCentre: { height: 22 },
  pLeaf: { width: '100%', minHeight: 50, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 9, paddingVertical: 7, borderRadius: 8, borderWidth: 1.5 },
  pLeafDot: { width: 20, height: 20, borderRadius: 10 },
  pLeafName: { fontSize: 11.5, lineHeight: 15, color: NAVY },
  pLeafPct: { marginTop: 2, fontSize: 11, fontWeight: '700' },
  pMore: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 12 },
  pChip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14, borderWidth: 1 },
  pChipText: { fontSize: 11, color: NAVY },
  feedback: { width: '100%', marginTop: 14, gap: 10, padding: 12, borderRadius: 12, borderWidth: 2, borderColor: Maple.blueSelected, backgroundColor: Maple.white },
  feedbackWide: { width: '82%', marginTop: 0, alignSelf: 'center', padding: 14 },
  feedbackHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  feedbackIcon: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center', borderRadius: 16, backgroundColor: LINE },
  feedbackTitle: { fontSize: 13, fontWeight: '800', color: NAVY },
  feedbackSummary: { marginTop: 3, fontSize: 12, lineHeight: 17, color: BODY },
  feedbackNext: { gap: 6 },
  feedbackLabel: { fontSize: 11, fontWeight: '700', color: NAVY, textTransform: 'uppercase', letterSpacing: 0.4 },
  feedbackList: { gap: 8 },
  feedbackListWide: { flexDirection: 'row', alignItems: 'stretch' },
  feedbackRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 10, borderWidth: 1.5 },
  feedbackText: { fontSize: 11.5, lineHeight: 15, fontWeight: '600', color: NAVY },
  feedbackDetail: { marginTop: 2, fontSize: 10.5, fontWeight: '700' },
});
