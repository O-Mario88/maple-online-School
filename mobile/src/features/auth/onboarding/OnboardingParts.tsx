import { Image, type Picture } from '@/components/picture';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Brand } from '@/features/public/palette';
import type { IconName } from '@/lib/icons';

import type { Onboarding, Wizard } from './useOnboarding';
import { Maple } from '@/constants/maple';

const STEP_LABELS = ['Your Role', 'Country & Curriculum', 'Grade & Subjects'] as const;

function Tick({ size = 22 }: { size?: number }) {
  return (
    <View style={[styles.tick, { width: size, height: size, borderRadius: size / 2 }]}>
      <Icon name="check" size={size * 0.62} color={Brand.surface} />
    </View>
  );
}

/** 1 Your Role — 2 Country & Curriculum — 3 Grade & Subjects (step 1 current). */
export function Steps({ phone = false }: { phone?: boolean }) {
  return (
    <View style={[styles.steps, phone && styles.stepsP]}>
      {STEP_LABELS.map((l, i) => (
        <View key={l} style={[styles.step, phone && styles.stepP]}>
          <View style={phone ? styles.stepTopP : styles.stepTop}>
            <View style={[styles.num, phone && styles.numP, i === 0 && styles.numOn]}>
              <Text style={[styles.numText, phone && styles.numTextP]}>{String(i + 1)}</Text>
            </View>
            {phone ? null : <Text style={[styles.stepText, i === 0 && styles.stepTextOn]}>{l}</Text>}
            {i < STEP_LABELS.length - 1 ? <View style={[styles.stepLine, phone && styles.stepLineP]} /> : null}
          </View>
          {phone ? <Text style={[styles.stepTextP, i === 0 && styles.stepTextOn]}>{l}</Text> : null}
        </View>
      ))}
    </View>
  );
}

/** Desktop cards draw the design's photo, or the role's icon on a tinted panel when there is none. */
function RoleArt({ photo, icon, tint }: { photo?: Picture; icon: IconName; tint: string }) {
  if (photo) return <Image decorative source={photo} style={styles.rolePhoto} contentFit="cover" />;
  return (
    <View style={[styles.rolePhoto, styles.rolePanel]}>
      <Icon name={icon} size={56} color={tint} />
    </View>
  );
}

/**
 * The four "I am a…" cards: photos on desktop, icon tiles on phones. On real pages the role is the
 * account's own: its card is ticked and the others can't be chosen.
 */
export function RoleCards({ w, o, phone = false }: { w: Wizard; o: Onboarding; phone?: boolean }) {
  return (
    <View style={[styles.roles, phone && styles.rolesP]}>
      {w.roles.map((r) => {
        const on = r.key === o.role;
        const locked = o.roleFixed && !on;
        return (
          <Pressable
            key={r.key}
            style={[styles.role, phone && styles.roleP, on && styles.roleOn, locked && styles.roleLocked]}
            onPress={() => o.setRole(r.key)}
            disabled={o.roleFixed}
            accessibilityRole="radio"
            accessibilityState={{ selected: on, disabled: locked }}
            accessibilityLabel={r.title}>
            {phone ? null : <RoleArt photo={r.photo} icon={r.icon} tint={r.tint} />}
            <View style={[styles.roleIcon, phone && styles.roleIconP]}>
              <Icon name={r.icon} size={phone ? 26 : 24} color={r.tint} />
            </View>
            <Text style={[styles.roleTitle, phone && styles.roleTitleP]}>{r.title}</Text>
            {phone ? null : <Text style={styles.roleBody}>{r.body}</Text>}
            {on ? (
              <View style={[styles.roleTick, phone && styles.roleTickP]}>
                <Tick size={phone ? 20 : 22} />
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

/** A select that steps to the next choice on each tap; with nothing else to choose it is plain text. */
export function Select({ label, onPress, lead, children, phone = false, chevron = 'chevronDown' }: { label: string; onPress?: () => void; lead?: ReactNode; children: ReactNode; phone?: boolean; chevron?: IconName }) {
  if (!onPress) {
    return (
      <View style={[styles.select, phone && styles.selectP]} accessibilityLabel={label}>
        {lead}
        <View style={styles.flex}>{children}</View>
      </View>
    );
  }
  return (
    <Pressable style={[styles.select, phone && styles.selectP]} onPress={onPress} accessibilityRole="button" accessibilityLabel={`${label}. Tap to change.`}>
      {lead}
      <View style={styles.flex}>{children}</View>
      <Icon name={chevron} size={16} color={Brand.ink} />
    </Pressable>
  );
}

/** A curriculum's crest, or a school icon when it has none. */
export function Crest({ curriculum, size = 26 }: { curriculum: Onboarding['curriculum']; size?: number }) {
  const round = { width: size, height: size, borderRadius: size / 2 };
  if (curriculum.crest) return <Image decorative source={curriculum.crest} style={round} />;
  return <Icon name="school" size={size * 0.75} color={Brand.blue} />;
}

export function CountryFlag({ country, size = 26 }: { country: Onboarding['country']; size?: number }) {
  if (country.flag) return <Image decorative source={country.flag} style={{ width: size, height: size * 0.62 }} />;
  return <Text style={{ fontSize: size * 0.7 }}>{country.flagEmoji ?? ''}</Text>;
}

/**
 * The class's subjects as chips. Desktop draws a page of them, with "Others" paging to the rest when the
 * class offers more than fit; phones draw them all (or the first `limit`). For a learner where the class has
 * CBC rules the chips are its electives, under a line saying what is included and how many to choose.
 */
export function SubjectChips({ o, phone = false, limit }: { o: Onboarding; phone?: boolean; limit?: number }) {
  const shown = phone ? o.offered.slice(0, limit) : o.chips;
  const wide = !phone && o.wideChips;
  return (
    <>
      {o.note ? (
        <Text style={[styles.tipText, styles.note]} accessibilityRole="text">
          {o.note.text}
        </Text>
      ) : null}
      <View style={[styles.chips, phone && styles.chipsP]}>
      {shown.map((s) => {
        const on = o.subjects.includes(s.name);
        return (
          <Pressable key={s.name} style={[styles.chip, phone && styles.chipP, wide && styles.chipWide, on && styles.chipOn]} onPress={() => o.toggleSubject(s.name)} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={s.name}>
            <Icon name={s.icon} size={phone ? 17 : 16} color={on ? Brand.blue : Brand.ink} />
            <Text style={[styles.chipText, phone && styles.chipTextP, wide && styles.chipTextWide, on && styles.chipTextOn]} numberOfLines={wide ? 2 : 1}>
              {s.name}
            </Text>
            {on ? <Tick size={phone ? 18 : 16} /> : null}
          </Pressable>
        );
      })}
      {!phone && o.morePages ? (
        <Pressable style={[styles.chip, wide && styles.chipWide]} onPress={o.nextChips} accessibilityRole="button" accessibilityLabel="Others. Show more subjects.">
          <Icon name="more" size={16} color={Brand.ink} />
          <Text style={styles.chipText}>Others</Text>
        </Pressable>
      ) : null}
      </View>
    </>
  );
}

/** Desktop: "Your Setup Summary" with the five choices and the reassurance tip. */
export function Summary({ o, tip = 'You can always change these settings later in your profile.' }: { o: Onboarding; tip?: string }) {
  const rows: { icon: IconName; label: string; value: string; lead?: ReactNode }[] = [
    { icon: 'people', label: 'Role', value: o.roleTitle },
    { icon: 'flag', label: 'Country', value: o.country.name, lead: <CountryFlag country={o.country} size={24} /> },
    { icon: 'school', label: 'Curriculum', value: o.curriculum.code, lead: <Crest curriculum={o.curriculum} size={24} /> },
    { icon: 'calendar', label: 'Grade', value: o.grade },
    { icon: 'notes', label: 'Subjects', value: o.subjects.length === 0 ? 'None yet' : o.subjects.length === 1 ? o.subjects[0] : `${o.subjects[0]} +${o.subjects.length - 1}` },
  ];
  return (
    <View style={styles.summary}>
      <Text style={styles.sumTitle}>Your Setup Summary</Text>
      <Text style={styles.sumSub}>Here’s what you’ve selected.</Text>
      <View style={styles.sumRows}>
        {rows.map((r) => (
          <View key={r.label} style={styles.sumRow}>
            <View style={styles.sumIcon}>{r.lead ?? <Icon name={r.icon} size={18} color={Brand.blue} />}</View>
            <Text style={styles.sumLabel}>{r.label}</Text>
            <Text style={styles.sumValue}>{r.value}</Text>
          </View>
        ))}
      </View>
      <View style={styles.tip}>
        <Icon name="sparkle" size={26} color={Brand.blue} />
        <Text style={styles.tipText}>{tip}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  tick: { backgroundColor: Brand.blue, alignItems: 'center', justifyContent: 'center' },
  steps: { flexDirection: 'row', alignItems: 'center' },
  stepsP: { justifyContent: 'space-between' },
  step: { flexDirection: 'row', alignItems: 'center' },
  stepP: { flex: 1, flexDirection: 'column', alignItems: 'center', gap: 6 },
  stepTop: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  stepTopP: { width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  num: { width: 34, height: 34, borderRadius: 17, backgroundColor: Maple.faint, alignItems: 'center', justifyContent: 'center' },
  numP: { width: 26, height: 26, borderRadius: 13 },
  numOn: { backgroundColor: Brand.blue },
  numText: { fontSize: 16, fontWeight: '600', color: Brand.surface },
  numTextP: { fontSize: 12 },
  stepText: { fontSize: 15.5, color: Maple.secondary },
  stepTextP: { fontSize: 10.5, color: Maple.secondary, textAlign: 'center' },
  stepTextOn: { color: Brand.blue, fontWeight: '600' },
  stepLine: { width: 120, height: 1, marginHorizontal: 16, backgroundColor: Maple.borderStrong },
  stepLineP: { position: 'absolute', right: -24, width: 48, marginHorizontal: 0 },
  roles: { flexDirection: 'row', gap: 15 },
  rolesP: { flexWrap: 'wrap', gap: 8 },
  role: { flex: 1, height: 256, overflow: 'hidden', borderRadius: 9, borderWidth: 1, borderColor: Maple.blueSelected, backgroundColor: Brand.surface },
  roleP: { flexGrow: 0, flexShrink: 0, flexBasis: '48.5%', height: 72, alignItems: 'center', justifyContent: 'center', gap: 4 },
  roleOn: { borderWidth: 2, borderColor: Brand.blue },
  roleLocked: { opacity: 0.5 },
  rolePanel: { alignItems: 'center', justifyContent: 'center', backgroundColor: Maple.blueSoft },
  rolePhoto: { width: '100%', height: 145 },
  roleIcon: { width: 52, height: 52, borderRadius: 26, marginTop: -26, marginLeft: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: Brand.surface },
  roleIconP: { width: 30, height: 30, marginTop: 0, marginLeft: 0, backgroundColor: 'transparent' },
  roleTitle: { marginTop: 8, marginLeft: 20, fontSize: 15, fontWeight: '700', color: Brand.ink },
  roleTitleP: { marginTop: 0, marginLeft: 0, fontSize: 12.5, fontWeight: '500' },
  roleBody: { marginTop: 4, marginHorizontal: 20, fontSize: 13, lineHeight: 17, color: Maple.body },
  roleTick: { position: 'absolute', top: 9, right: 12 },
  roleTickP: { top: 6, right: 6 },
  select: { height: 37, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 13, borderRadius: 7, borderWidth: 1, borderColor: Maple.border, backgroundColor: Brand.surface },
  selectP: { height: 36 },
  note: { flex: 0, marginBottom: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 9 },
  chipsP: { gap: 8 },
  chip: { width: 133, height: 37, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, borderRadius: 6, borderWidth: 1, borderColor: Maple.border, backgroundColor: Brand.surface },
  chipP: { width: '48.5%', height: 38 },
  chipWide: { width: 182 },
  chipTextWide: { lineHeight: 13 },
  chipOn: { borderColor: Brand.blue, backgroundColor: Maple.blueSoft },
  chipText: { flex: 1, fontSize: 11.5, color: Brand.ink, letterSpacing: -0.2 },
  chipTextP: { fontSize: 11 },
  chipTextOn: { color: Brand.blue },
  summary: { padding: 15, paddingTop: 20, borderRadius: 10, backgroundColor: Brand.surface },
  sumTitle: { fontSize: 16.5, fontWeight: '700', color: Brand.ink },
  sumSub: { marginTop: 8, fontSize: 13, color: Maple.body },
  sumRows: { marginTop: 10 },
  sumRow: { height: 48, flexDirection: 'row', alignItems: 'center', gap: 14, borderTopWidth: 1, borderTopColor: Maple.blueSelected },
  sumIcon: { width: 30, alignItems: 'center' },
  sumLabel: { width: 100, fontSize: 13, color: Maple.navy },
  sumValue: { flex: 1, fontSize: 13, fontWeight: '600', color: Brand.ink },
  tip: { flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 14, paddingHorizontal: 14, paddingVertical: 16, borderRadius: 9, backgroundColor: Maple.blueSelected },
  tipText: { flex: 1, fontSize: 12.5, lineHeight: 18, color: Maple.body },
});
