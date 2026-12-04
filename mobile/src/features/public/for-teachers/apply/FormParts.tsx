/**
 * The pieces the teacher application's steps are built from, drawn as the Dec 2026 references draw them:
 * a bordered section with its icon, a labelled input with an icon inside it, a dropdown that opens in
 * place, checkbox chips, radio buttons, a dashed upload tile and the list of uploaded documents.
 */
import { type ReactNode, useState } from 'react';
import { Platform, StyleSheet, Text, TextInput, type TextInputProps, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Tap } from '@/components/ui';
import { ControlHeight, IconSize, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import type { IconName } from '@/lib/icons';

import type { Choice } from './application';

const TILE = 44;
const BOX = 18;
const DOT = 10;

export function IconTile({ icon, size = TILE }: { icon: IconName; size?: number }) {
  return (
    <View style={[s.tile, { width: size, height: size }]}>
      <Icon name={icon} size={size > TILE ? IconSize.feature : IconSize.section} color={Maple.blue} />
    </View>
  );
}

function Star() {
  return <Text style={s.star}> *</Text>;
}

interface PanelProps {
  icon: IconName;
  title: string;
  sub?: string;
  required?: boolean;
  badge?: 'Required' | 'Optional';
  children: ReactNode;
}

/** A section of a step: its icon, title, a line under it, and what it asks. */
export function Panel({ icon, title, sub, required = false, badge, children }: PanelProps) {
  return (
    <View style={s.panel}>
      <View style={s.panelHead}>
        <Icon name={icon} size={IconSize.section} color={Maple.blue} />
        <View style={s.grow}>
          <View style={s.titleRow}>
            <Text style={s.panelTitle} accessibilityRole="header">
              {title}
              {required ? <Star /> : null}
            </Text>
            {badge ? <Text style={[s.badge, badge === 'Optional' && s.badgeQuiet]}>{badge}</Text> : null}
          </View>
          {sub ? <Text style={s.panelSub}>{sub}</Text> : null}
        </View>
      </View>
      {children}
    </View>
  );
}

/** Fields or sections side by side while there's room for each, one under another when there isn't. */
export function Cols({ min = 260, children }: { min?: number; children: ReactNode }) {
  const items = Array.isArray(children) ? children : [children];
  return (
    <View style={s.cols}>
      {items.map((child, i) => (child ? <View key={i} style={[s.col, { flexBasis: min }]}>{child}</View> : null))}
    </View>
  );
}

export function Label({ text, required = false }: { text: string; required?: boolean }) {
  return (
    <Text style={s.label}>
      {text}
      {required ? <Star /> : null}
    </Text>
  );
}

type BoxProps = Omit<TextInputProps, 'style' | 'onChangeText' | 'onChange'> & {
  label: string;
  required?: boolean;
  icon?: IconName;
  onChange?: (text: string) => void;
  /** Keep the label for screen readers only (a row of fields under one heading). */
  quiet?: boolean;
  /** The label shown, when it differs from the one read out ("Institution" for "Institution 2"). */
  shown?: string;
};

/** A labelled input with its icon inside the box, as the references draw every field. */
export function TextBox({ label, shown, required, icon, onChange, quiet = false, editable = true, multiline, ...input }: BoxProps) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={s.field}>
      {quiet ? null : <Label text={shown ?? label} required={required} />}
      <View style={[s.box, multiline && s.boxTall, focused && s.boxFocus, !editable && s.boxLocked]}>
        {icon ? <Icon name={icon} size={IconSize.standard} color={Maple.secondary} /> : null}
        <TextInput
          {...input}
          editable={editable}
          multiline={multiline}
          accessibilityLabel={label}
          placeholderTextColor={Maple.muted}
          onChangeText={onChange}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          textAlignVertical={multiline ? 'top' : 'center'}
          style={[s.input, multiline && s.inputTall]}
        />
      </View>
    </View>
  );
}

interface SelectProps<K extends string> {
  label: string;
  required?: boolean;
  icon?: IconName;
  value: K | '';
  choices: readonly Choice<K>[];
  placeholder: string;
  onChange: (key: K) => void;
  quiet?: boolean;
  shown?: string;
}

/** A dropdown that opens its choices in place, under the box. */
export function Select<K extends string>({ label, shown, required, icon, value, choices, placeholder, onChange, quiet = false }: SelectProps<K>) {
  const [open, setOpen] = useState(false);
  const chosen = choices.find((c) => c.key === value);
  return (
    <View style={s.field}>
      {quiet ? null : <Label text={shown ?? label} required={required} />}
      <Tap onPress={() => setOpen((o) => !o)} label={`${label}: ${chosen?.label ?? 'not chosen'}`} hint="Opens the choices" style={[s.box, open && s.boxFocus]} hoverStyle={s.boxHover}>
        {icon ? <Icon name={icon} size={IconSize.standard} color={Maple.secondary} /> : null}
        <Text style={[s.input, s.selectText, !chosen && s.placeholder]} numberOfLines={1}>
          {chosen?.label ?? placeholder}
        </Text>
        <Icon name={open ? 'chevronUp' : 'chevronDown'} size={IconSize.inline} color={Maple.secondary} />
      </Tap>
      {open ? (
        <View style={s.menu}>
          {choices.map((c) => (
            <Tap
              key={c.key}
              role="radio"
              checked={c.key === value}
              label={c.label}
              onPress={() => {
                onChange(c.key);
                setOpen(false);
              }}
              style={[s.option, c.key === value && s.optionOn]}
              hoverStyle={s.optionHover}>
              <Text style={[s.optionText, c.key === value && s.optionTextOn]}>{c.label}</Text>
              {c.key === value ? <Icon name="check" size={IconSize.inline} color={Maple.blue} /> : null}
            </Tap>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function CheckBox({ checked }: { checked: boolean }) {
  return <View style={[s.check, checked && s.checkOn]}>{checked ? <Icon name="check" size={IconSize.inline} color={Maple.white} /> : null}</View>;
}

/** A choice that can be ticked alongside others: a bordered chip with its box. */
export function CheckChip({ label, checked, onPress }: { label: string; checked: boolean; onPress: () => void }) {
  return (
    <Tap role="checkbox" checked={checked} label={label} onPress={onPress} style={[s.chip, checked && s.chipOn]} hoverStyle={s.chipHover}>
      <CheckBox checked={checked} />
      <Text style={s.chipText}>{label}</Text>
    </Tap>
  );
}

/** A tick box with a sentence beside it; links in the sentence sit outside the box's tap. */
export function CheckLine({ label, checked, onPress, children }: { label: string; checked: boolean; onPress: () => void; children: ReactNode }) {
  return (
    <View style={s.checkLine}>
      <Tap role="checkbox" checked={checked} label={label} onPress={onPress} style={s.checkTap}>
        <CheckBox checked={checked} />
      </Tap>
      <Text style={s.checkText}>{children}</Text>
    </View>
  );
}

/** One choice among several, each with its round button. */
export function Radios<K extends string>({ choices, value, onChange }: { choices: readonly Choice<K>[]; value: K | ''; onChange: (key: K) => void }) {
  return (
    <View style={s.radios} accessibilityRole="radiogroup">
      {choices.map((c) => (
        <Tap key={c.key} role="radio" checked={c.key === value} label={c.label} onPress={() => onChange(c.key)} style={s.radio}>
          <View style={[s.ring, c.key === value && s.ringOn]}>{c.key === value ? <View style={s.dot} /> : null}</View>
          <Text style={s.checkText}>{c.label}</Text>
        </Tap>
      ))}
    </View>
  );
}

/**
 * A dashed tile that opens the file chooser. Choosing files is web-only for now (the phone apps have
 * no document picker), so on a phone the tile says where to upload instead of pretending to.
 */
export function UploadTile({ title, onPress, busy = false }: { title: string; onPress?: () => void; busy?: boolean }) {
  const body = (
    <>
      <Icon name="cloudUpload" size={IconSize.section} color={Maple.blue} />
      <Text style={s.uploadTitle}>{busy ? 'Uploading…' : title}</Text>
      <Text style={s.uploadNote}>{onPress ? 'PDF, JPG or PNG (Max 10 MB)' : 'Upload this from Maple on the web.'}</Text>
    </>
  );
  if (!onPress) return <View style={s.upload}>{body}</View>;
  return (
    <Tap label={title} onPress={onPress} disabled={busy} style={s.upload} hoverStyle={s.uploadHover}>
      {body}
    </Tap>
  );
}

export interface DocumentRow {
  id: string;
  fileName: string;
  size: number;
  url: string;
}

const MB = 1_048_576;
const KB = 1024;
const sizeOf = (bytes: number) => (bytes >= MB ? `${(bytes / MB).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / KB))} KB`);

/** Opens a signed document link in a new tab on the web; the link lasts a few minutes. */
function openDocument(url: string) {
  if (Platform.OS === 'web' && typeof window !== 'undefined') window.open(url, '_blank', 'noopener,noreferrer');
}

/** The documents uploaded for one kind: open each, or remove it while the application can change. */
export function DocumentRows({ docs, onRemove }: { docs: readonly DocumentRow[]; onRemove?: (id: string) => void }) {
  if (docs.length === 0) return null;
  return (
    <View style={s.docs}>
      {docs.map((d) => (
        <View key={d.id} style={s.doc}>
          <Icon name="doc" size={IconSize.inline} color={Maple.successText} />
          <Tap role="link" label={`Open ${d.fileName}`} onPress={() => openDocument(d.url)} style={s.grow}>
            <Text style={s.docName} numberOfLines={1}>
              {d.fileName}
            </Text>
          </Tap>
          <Text style={s.docSize}>{sizeOf(d.size)}</Text>
          {onRemove ? (
            <Tap label={`Remove ${d.fileName}`} onPress={() => onRemove(d.id)} style={s.docRemove} hoverStyle={s.boxHover}>
              <Icon name="trash" size={IconSize.inline} color={Maple.secondary} />
            </Tap>
          ) : null}
        </View>
      ))}
    </View>
  );
}

/** A bordered button with an icon: Save as Draft, Back, Add Another…. */
interface OutlineButtonProps {
  label: string;
  icon: IconName;
  onPress: () => void;
  disabled?: boolean;
  /** Fill the width it sits in (a card's only button) rather than fit its label. */
  stretch?: boolean;
}

export function OutlineButton({ label, icon, onPress, disabled = false, stretch = false }: OutlineButtonProps) {
  return (
    <Tap label={label} onPress={onPress} disabled={disabled} style={[s.outline, stretch && s.outlineStretch, disabled && s.outlineOff]} hoverStyle={s.outlineHover}>
      <Icon name={icon} size={IconSize.standard} color={disabled ? Maple.disabledText : Maple.navy} />
      <Text style={[s.outlineText, disabled && s.outlineTextOff]}>{label}</Text>
    </Tap>
  );
}

const webFocus = Platform.select({ web: { boxShadow: `0 0 0 3px ${Maple.blueSelected}` } as object, default: {} });
const webNoOutline = Platform.select({ web: { outlineStyle: 'none' } as object, default: {} });

const s = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  cols: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.md },
  col: { flexGrow: 1, flexShrink: 1, minWidth: 0 },
  tile: { borderRadius: Radii.card, backgroundColor: Maple.blueSoft, alignItems: 'center', justifyContent: 'center' },
  star: { color: Maple.error },
  panel: { borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.card, backgroundColor: Maple.surface, padding: Space.lg, gap: Space.md },
  panelHead: { flexDirection: 'row', gap: Space.sm, alignItems: 'flex-start' },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, flexWrap: 'wrap' },
  panelTitle: { ...TypeScale.cardTitle, fontWeight: '700', color: Maple.navy },
  panelSub: { ...TypeScale.meta, color: Maple.secondary, marginTop: Space.xxs },
  badge: { ...TypeScale.meta, fontWeight: '600', color: Maple.blueText, backgroundColor: Maple.blueSoft, borderRadius: Radii.control, paddingHorizontal: Space.xs },
  badgeQuiet: { color: Maple.secondary, backgroundColor: Maple.subtle },
  label: { ...TypeScale.label, fontWeight: '600', color: Maple.navy },
  field: { gap: Space.xs, minWidth: 0 },
  box: {
    minHeight: ControlHeight.touch,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    paddingHorizontal: Space.sm,
    borderWidth: 1,
    borderColor: Maple.border,
    borderRadius: Radii.control,
    backgroundColor: Maple.surface,
  },
  boxTall: { alignItems: 'flex-start', paddingVertical: Space.xs },
  boxFocus: { borderColor: Maple.blue, ...webFocus },
  boxHover: { backgroundColor: Maple.subtle },
  boxLocked: { backgroundColor: Maple.subtle },
  input: { flex: 1, minWidth: 0, minHeight: ControlHeight.standard, paddingVertical: 0, ...TypeScale.bodySecondary, color: Maple.navy, ...webNoOutline },
  inputTall: { minHeight: ControlHeight.large * 2, paddingTop: Space.xs },
  selectText: { lineHeight: ControlHeight.standard },
  placeholder: { color: Maple.muted },
  menu: { borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.control, backgroundColor: Maple.surface, paddingVertical: Space.xxs },
  option: { minHeight: ControlHeight.standard, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Space.sm },
  optionOn: { backgroundColor: Maple.blueSoft },
  optionHover: { backgroundColor: Maple.subtle },
  optionText: { ...TypeScale.bodySecondary, color: Maple.body },
  optionTextOn: { color: Maple.blueText, fontWeight: '600' },
  chip: {
    minHeight: ControlHeight.standard,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    paddingHorizontal: Space.sm,
    borderWidth: 1,
    borderColor: Maple.border,
    borderRadius: Radii.control,
    backgroundColor: Maple.surface,
  },
  chipOn: { borderColor: Maple.blue, backgroundColor: Maple.blueSoft },
  chipHover: { borderColor: Maple.blueLine },
  chipText: { ...TypeScale.label, color: Maple.navy },
  checkLine: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.sm },
  checkTap: { minHeight: ControlHeight.compact, justifyContent: 'center' },
  checkText: { ...TypeScale.bodySecondary, color: Maple.body, flexShrink: 1, paddingTop: Space.xxs },
  check: { width: BOX, height: BOX, borderRadius: Space.xxs, borderWidth: 1.5, borderColor: Maple.borderStrong, alignItems: 'center', justifyContent: 'center' },
  checkOn: { backgroundColor: Maple.blue, borderColor: Maple.blue },
  radios: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.lg },
  radio: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, minHeight: ControlHeight.standard },
  ring: { width: BOX + 2, height: BOX + 2, borderRadius: Radii.pill, borderWidth: 1.5, borderColor: Maple.borderStrong, alignItems: 'center', justifyContent: 'center' },
  ringOn: { borderColor: Maple.blue },
  dot: { width: DOT, height: DOT, borderRadius: Radii.pill, backgroundColor: Maple.blue },
  upload: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: Space.xxs,
    padding: Space.md,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: Maple.blueLine,
    borderRadius: Radii.card,
    backgroundColor: Maple.surface,
  },
  uploadHover: { backgroundColor: Maple.blueSoft },
  uploadTitle: { ...TypeScale.label, fontWeight: '700', color: Maple.navy, textAlign: 'center' },
  uploadNote: { ...TypeScale.meta, color: Maple.secondary, textAlign: 'center' },
  docs: { gap: Space.xs },
  doc: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, paddingHorizontal: Space.sm, minHeight: ControlHeight.standard, borderRadius: Radii.control, backgroundColor: Maple.successSoft },
  docName: { ...TypeScale.label, color: Maple.navy, textDecorationLine: 'underline' },
  docSize: { ...TypeScale.meta, color: Maple.secondary },
  docRemove: { width: ControlHeight.compact, height: ControlHeight.compact, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.control },
  outline: {
    alignSelf: 'flex-start',
    minHeight: ControlHeight.large,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Space.xs,
    paddingHorizontal: Space.lg,
    borderWidth: 1,
    borderColor: Maple.border,
    borderRadius: Radii.control,
    backgroundColor: Maple.surface,
  },
  outlineStretch: { alignSelf: 'stretch' },
  outlineHover: { backgroundColor: Maple.subtle },
  outlineOff: { backgroundColor: Maple.disabledSurface, borderColor: Maple.disabledBorder },
  outlineText: { ...TypeScale.button, color: Maple.navy },
  outlineTextOff: { color: Maple.disabledText },
});
