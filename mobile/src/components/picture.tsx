/**
 * Maple's Image: expo-image (a plain <img> on the web, components/image-view.web.tsx) with one rule on top. Interface icons are never
 * raster. When a page passes one of the icon crops from the reference
 * screenshots (listed in mock/icon-art.ts), it is drawn as a crisp Lucide
 * vector in a soft tile of the same size; photographs, covers and logos pass
 * straight through to the image element.
 */
import type { ImageProps } from 'expo-image';
import { useState } from 'react';
import { Image as NativeImage, type LayoutChangeEvent, StyleSheet, View, type ViewStyle } from 'react-native';

import { Icon } from '@/components/icon';
import { ImageView } from '@/components/image-view';
import { Maple } from '@/constants/maple';
import type { IconName } from '@/lib/icons';
import { mockData } from '@/lib/mock';
import { Palette } from '@/constants/palette';

export type Tone = 'blue' | 'green' | 'amber' | 'red' | 'teal' | 'slate';

/** A vector icon in a soft tile, passed where a page would otherwise pass an image. */
export interface IconArt {
  readonly art: { readonly icon: IconName; readonly tone: Tone };
}

export const iconArt = (icon: IconName, tone: Tone): IconArt => ({ art: { icon, tone } });

const isIconArt = (source: unknown): source is IconArt => typeof source === 'object' && source !== null && 'art' in source;

/** What a page can show in an image's place: a photo or bundled file, or an icon tile. */
export type Picture = ImageProps['source'] | IconArt;

const TONES: Readonly<Record<Tone, { fg: string; bg: string }>> = {
  blue: { fg: Maple.blue, bg: Maple.blueSoft },
  green: { fg: Maple.successText, bg: Maple.successSoft },
  amber: { fg: Maple.warningText, bg: Maple.warningSoft },
  red: { fg: Maple.errorText, bg: Maple.errorSoft },
  teal: { fg: Palette.teal900, bg: Palette.teal100b },
  slate: { fg: Maple.secondary, bg: Palette.blue100 },
};

/** A tone's glyph and tile colours, for a tinted surface that sits with these tiles (a count chip, say). */
export const toneColors = (tone: Tone): { fg: string; bg: string } => TONES[tone];

/** The icon glyph fills about this much of its tile. */
const GLYPH_RATIO = 0.55;
const FALLBACK_SIZE = 24;

/** Bundled assets are numbers on phones and {uri, width, height} objects on the web; both are stable per asset. */
function artFor(source: Picture) {
  if (isIconArt(source)) return source.art;
  if (source === null || source === undefined || typeof source === 'string') return undefined;
  return mockData()?.iconArt.get(source);
}

/**
 * A picture's whole address, for an API answer that names it (a design build's sample covers): a bundled asset's
 * address on this device, or an { uri } as it is, made whole against the page on the web. None for icon art.
 */
export function pictureAddress(source: unknown): string | null {
  let uri: string | null = null;
  if (typeof source === 'number') uri = NativeImage.resolveAssetSource(source)?.uri ?? null;
  else if (source && typeof source === 'object' && 'uri' in source && typeof source.uri === 'string') uri = source.uri;
  if (!uri || /^[a-z][a-z0-9+.-]*:/i.test(uri)) return uri;
  return typeof window !== 'undefined' && window.location?.origin ? new URL(uri, window.location.origin).href : uri;
}

/**
 * Every image says what it shows, or says it is decoration. A photo beside its own caption, an
 * avatar beside the person's name or a cover beside the title is `decorative`: screen readers skip
 * it (an empty alt on the web). Anything else gets an `accessibilityLabel`, read out and used as alt.
 */
type Described = { accessibilityLabel: string; decorative?: false } | { decorative: true; accessibilityLabel?: undefined };
export type MapleImageProps = Omit<ImageProps, 'accessibilityLabel' | 'alt' | 'accessible' | 'source'> & { source?: Picture } & Described;

/**
 * Screen readers skip a decorative image: an empty alt on the web, hidden on iOS and Android.
 * expo-image's web image takes its alt from accessibilityLabel (not alt), so both are set.
 */
const DECORATIVE = { alt: '', accessibilityLabel: '', accessible: false, importantForAccessibility: 'no' } as const;

export function Image({ decorative = false, ...props }: MapleImageProps) {
  const art = artFor(props.source);
  const label = decorative ? undefined : props.accessibilityLabel;
  if (art) return <IconTile icon={art.icon} tone={art.tone} style={props.style as ViewStyle} label={label} />;
  const source = props.source as ImageProps['source'];
  return <ImageView {...props} source={source} {...(decorative ? DECORATIVE : { alt: label, accessible: true })} />;
}

interface IconTileProps {
  icon: IconName;
  tone: Tone;
  style?: ViewStyle;
  label?: string;
}

function IconTile({ icon, tone, style, label }: IconTileProps) {
  const flat = StyleSheet.flatten(style) ?? {};
  const fixed = Math.min(typeof flat.width === 'number' ? flat.width : Infinity, typeof flat.height === 'number' ? flat.height : Infinity);
  const [measured, setMeasured] = useState<number | null>(null);
  const side = Number.isFinite(fixed) ? fixed : (measured ?? FALLBACK_SIZE);
  const colors = TONES[tone];
  const onLayout = Number.isFinite(fixed)
    ? undefined
    : (e: LayoutChangeEvent) => setMeasured(Math.min(e.nativeEvent.layout.width, e.nativeEvent.layout.height) || FALLBACK_SIZE);
  return (
    <View
      onLayout={onLayout}
      style={[s.tile, { borderRadius: Math.round(side * 0.28), backgroundColor: colors.bg }, style]}
      accessible={Boolean(label)}
      accessibilityLabel={label}
      accessibilityRole={label ? 'image' : undefined}>
      <Icon name={icon} size={Math.max(12, Math.round(side * GLYPH_RATIO))} color={colors.fg} />
    </View>
  );
}

const s = StyleSheet.create({
  tile: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
});
