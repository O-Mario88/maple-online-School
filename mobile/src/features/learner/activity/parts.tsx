/** Small pieces the activity page's cards share: a titled card, the two buttons, a text box, faces, a ring and a chip. */
import { type ReactNode, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, type TextInputProps, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { Icon } from '@/components/icon';
import { Image, type Picture } from '@/components/picture';
import { Tap } from '@/components/ui';
import { ControlHeight, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import type { IconName } from '@/lib/icons';
import { useWindowDimensions } from '@/lib/window-size';

import { TONES, ui } from './page-style';

/** Below this width the page is one narrow column: dividing rules go and rows stack. */
const NARROW = 600;

/** Whether the page is drawn on a phone-width screen. */
export function useNarrow(): boolean {
  return useWindowDimensions().width < NARROW;
}

interface CardProps {
  readonly title?: string;
  readonly icon?: IconName;
  /** Beside the title, at the card's right edge. */
  readonly aside?: ReactNode;
  /** Straight after the title: "3 online". */
  readonly beside?: ReactNode;
  readonly wide?: boolean;
  readonly children: ReactNode;
}

export function PageCard({ title, icon, aside, beside, wide = false, children }: CardProps) {
  return (
    <View style={[ui.card, wide && ui.cardWide]}>
      {title ? (
        <View style={ui.between}>
          <View style={[ui.titleRow, ui.headingRoom]}>
            {icon ? <Icon name={icon} size={22} color={Maple.blue} /> : null}
            <Text style={ui.title} accessibilityRole="header">
              {title}
            </Text>
            {beside}
          </View>
          {aside}
        </View>
      ) : null}
      {children}
    </View>
  );
}

interface PageButtonProps {
  readonly label: string;
  readonly onPress: () => void | Promise<unknown>;
  readonly icon?: IconName;
  /** An arrow after the label, for the button that moves on. */
  readonly forward?: boolean;
  /** An icon after the label instead of the arrow. */
  readonly trailing?: IconName;
  /** `danger` is outlined in red: it ends something. */
  readonly look?: 'main' | 'quiet' | 'danger';
  readonly disabled?: boolean;
  readonly block?: boolean;
  readonly says?: string;
}

/** The page's button: Maple Blue for the step forward, outlined for the rest. It stays busy while its action runs. */
export function PageButton({ label, onPress, icon, forward = false, trailing, look = 'main', disabled = false, block = false, says }: PageButtonProps) {
  const [busy, setBusy] = useState(false);
  const off = disabled || busy;
  const main = look === 'main';
  const color = off ? Maple.disabledText : main ? Maple.white : look === 'danger' ? Maple.errorText : Maple.navy;
  const press = () => {
    const done = onPress();
    if (!(done instanceof Promise)) return;
    setBusy(true);
    void done.catch(() => undefined).finally(() => setBusy(false));
  };
  return (
    <Tap onPress={press} disabled={off} label={says ?? label} style={[styles.button, main ? styles.main : styles.quiet, look === 'danger' && styles.danger, off && (main ? styles.mainOff : styles.quietOff), block && styles.block]} hoverStyle={main ? styles.mainHover : styles.quietHover}>
      {busy ? <ActivityIndicator size="small" color={color} /> : icon ? <Icon name={icon} size={18} color={color} /> : null}
      <Text style={[styles.buttonText, { color }]} numberOfLines={1}>
        {label}
      </Text>
      {(forward || trailing) && !busy ? <Icon name={trailing ?? 'arrowRight'} size={18} color={color} /> : null}
    </Tap>
  );
}

interface LinkButtonProps {
  readonly label: string;
  readonly onPress: () => void;
  readonly icon?: IconName;
  readonly lead?: boolean;
  /** The words alone, underlined, with no arrow: a link in a table's row. */
  readonly plain?: boolean;
  /** Its spoken name, where the words alone don't say which row they belong to. */
  readonly says?: string;
  /** Given where it shows or hides what is under it, so it is spoken as a button that opens, not a link to a page. */
  readonly expanded?: boolean;
}

/** A text link with an arrow: "View marking guide →". `lead` puts the icon first and underlines the words. */
export function LinkButton({ label, onPress, icon = 'arrowRight', lead = false, plain = false, says, expanded }: LinkButtonProps) {
  const glyph = <Icon name={icon} size={lead ? 18 : 16} color={Maple.blueText} />;
  return (
    <Tap onPress={onPress} label={says ?? label} role={expanded === undefined ? 'link' : 'button'} expanded={expanded} style={styles.linkRow}>
      {lead ? glyph : null}
      <Text style={[ui.link, (lead || plain) && styles.underlined]}>{label}</Text>
      {lead || plain ? null : glyph}
    </Tap>
  );
}

interface TextBoxProps extends Omit<TextInputProps, 'style'> {
  readonly label: string;
  /** Read by a screen reader only: the question is already written beside a numbered box. */
  readonly hideLabel?: boolean;
  readonly tall?: boolean;
  /** Icons inside the box's right edge (attach, camera). */
  readonly tools?: ReactNode;
  /** An icon at the box's left edge, such as an envelope for an email. */
  readonly icon?: IconName;
}

export function TextBox({ label, hideLabel = false, tall = false, tools, icon, editable = true, ...input }: TextBoxProps) {
  return (
    <View style={ui.stackTight}>
      {hideLabel ? null : <Text style={ui.label}>{label}</Text>}
      <View>
        <TextInput {...input} editable={editable} multiline={tall} accessibilityLabel={label} placeholderTextColor={Maple.muted} style={[ui.input, tall && ui.inputTall, tools ? styles.withTools : null, icon && styles.withIcon, !editable && ui.inputOff]} />
        {icon ? (
          <View style={styles.inputIcon} pointerEvents="none">
            <Icon name={icon} size={18} color={Maple.navy} />
          </View>
        ) : null}
        {tools ? <View style={styles.tools}>{tools}</View> : null}
      </View>
    </View>
  );
}

export function IconTap({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return (
    <Tap onPress={onPress} label={label} style={styles.iconTap} hoverStyle={styles.iconTapHover}>
      <Icon name={icon} size={20} color={Maple.secondary} />
    </Tap>
  );
}

export function Face({ face, name, size = 40, square = false }: { face: Picture | null; name: string; size?: number; square?: boolean }) {
  const box = { width: size, height: size, borderRadius: square ? Radii.control : size / 2 };
  if (face) return <Image source={face} decorative style={box} contentFit="cover" />;
  return (
    <View style={[styles.initial, box]}>
      {name.trim() ? <Text aria-hidden style={styles.initialText}>{name.trim().charAt(0).toUpperCase()}</Text> : <Icon name="person" size={Math.round(size * 0.55)} color={Maple.navy} />}
    </View>
  );
}

/** The design's green disc with a white tick: an outcome met, a part handed in. */
export function Done({ size = 22 }: { size?: number }) {
  return (
    <View style={[styles.doneDisc, { width: size, height: size, borderRadius: size / 2 }]}>
      <Icon name="tick" size={Math.round(size * 0.64)} color={Maple.white} strokeWidth={3} />
    </View>
  );
}

/** Faces overlapping in a row, as on the Study Squad card. Names, where known, give the letter of a face with no photo. */
export function FaceStack({ faces, names = [], size = 44 }: { faces: readonly (Picture | null)[]; names?: readonly string[]; size?: number }) {
  return (
    <View style={styles.faces}>
      {faces.map((face, i) => (
        <View key={i} style={[styles.faceRing, { borderRadius: (size + 4) / 2 }, i > 0 && { marginLeft: -size / 4 }]}>
          <Face face={face} name={names[i] ?? ''} size={size} />
        </View>
      ))}
    </View>
  );
}

interface RingProps {
  readonly percent: number;
  readonly size: number;
  readonly line: number;
  readonly color?: string;
  readonly says: string;
  readonly big?: boolean;
}

export function Ring({ percent, size, line, color = Maple.navy, says, big = false }: RingProps) {
  const radius = (size - line) / 2;
  const around = 2 * Math.PI * radius;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }} accessible accessibilityRole="image" accessibilityLabel={says}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={Maple.blueSelected} strokeWidth={line} />
        <Circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={color} strokeWidth={line} strokeLinecap="round" strokeDasharray={`${(around * percent) / 100} ${around}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      </Svg>
      <Text style={big ? styles.ringBig : styles.ringText}>{`${percent}%`}</Text>
    </View>
  );
}

export function Chip({ label, tone }: { label: string; tone: keyof typeof TONES }) {
  return (
    <View style={[ui.chip, { backgroundColor: TONES[tone].bg }]}>
      <Text style={[ui.chipText, { color: TONES[tone].fg }]}>{label}</Text>
    </View>
  );
}

/** A numbered question: the navy circle and what it asks, with its answer under it. */
export function Numbered({ number, prompt, aside, children }: { number: number; prompt: string; aside?: ReactNode; children?: ReactNode }) {
  return (
    <View style={styles.numbered}>
      <View style={ui.number}>
        <Text style={ui.numberText}>{String(number)}</Text>
      </View>
      <View style={[ui.grow, ui.stackTight]}>
        {prompt || aside ? (
          <View style={[ui.wrap, styles.promptRow]}>
            <Text style={[ui.label, styles.prompt]}>{prompt}</Text>
            {aside}
          </View>
        ) : null}
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  button: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Space.xs, minHeight: ControlHeight.touch, paddingHorizontal: Space.lg, borderRadius: Radii.controlLarge, borderWidth: 1 },
  block: { alignSelf: 'stretch' },
  main: { borderColor: Maple.blue, backgroundColor: Maple.blue },
  mainHover: { backgroundColor: Maple.blueHover },
  mainOff: { borderColor: Maple.disabledBorder, backgroundColor: Maple.disabledSurface },
  quietOff: { borderColor: Maple.disabledBorder },
  quiet: { borderColor: Maple.blue, backgroundColor: Maple.surface },
  danger: { borderColor: Maple.errorBorder },
  quietHover: { backgroundColor: Maple.blueSoft },
  buttonText: { ...TypeScale.button },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs, alignSelf: 'flex-start', minHeight: ControlHeight.compact },
  underlined: { textDecorationLine: 'underline' },
  withIcon: { paddingLeft: 44 },
  inputIcon: { position: 'absolute', left: 14, top: 0, bottom: 0, justifyContent: 'center' },
  withTools: { paddingRight: 88 },
  tools: { position: 'absolute', right: Space.xs, top: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', gap: Space.xxs },
  iconTap: { width: ControlHeight.compact, height: ControlHeight.compact, borderRadius: Radii.control, alignItems: 'center', justifyContent: 'center' },
  iconTapHover: { backgroundColor: Maple.blueSoft },
  initial: { alignItems: 'center', justifyContent: 'center', backgroundColor: Maple.blueSelected },
  initialText: { ...TypeScale.label, fontWeight: '700', color: Maple.navy },
  faces: { flexDirection: 'row', alignItems: 'center' },
  faceRing: { padding: 2, backgroundColor: Maple.surface },
  doneDisc: { alignItems: 'center', justifyContent: 'center', backgroundColor: Maple.success },
  ringText: { ...TypeScale.cardTitle, fontWeight: '700', color: Maple.navy },
  ringBig: { ...TypeScale.kpi, color: Maple.navy },
  numbered: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.sm },
  promptRow: { minHeight: 28, columnGap: Space.lg },
  prompt: { flexShrink: 1 },
});
