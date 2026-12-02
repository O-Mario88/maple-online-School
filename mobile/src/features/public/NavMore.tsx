/** "More" in the public top bar: the section links that don't fit beside the buttons, in a list under it. */
import { type Href, router } from 'expo-router';
import { type ComponentRef, useRef, useState } from 'react';
import { Modal, type StyleProp, StyleSheet, Text, type TextStyle, useWindowDimensions, View, type ViewStyle } from 'react-native';

import { Icon } from '@/components/icon';
import { Tap } from '@/components/ui';
import { ControlHeight, Maple, Radii, Space, TypeScale } from '@/constants/maple';

const MENU_WIDTH = 220;
const MORE_CHEVRON = 13;

export interface NavMoreLink {
  label: string;
  href: Href;
}

interface NavMoreProps {
  links: readonly NavMoreLink[];
  /** The page's section, when it is one of these links: More then reads as the active section. */
  active?: string;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  activeTextStyle?: StyleProp<TextStyle>;
}

/** The label and chevron More draws, for the bar to measure. */
export function MoreLabel({ textStyle }: { textStyle?: StyleProp<TextStyle> }) {
  return (
    <View style={s.label}>
      <Text style={textStyle}>More</Text>
      <Icon name="chevronDown" size={MORE_CHEVRON} color={Maple.navy} />
    </View>
  );
}

export function NavMore({ links, active, style, textStyle, activeTextStyle }: NavMoreProps) {
  const anchor = useRef<ComponentRef<typeof View>>(null);
  const { width } = useWindowDimensions();
  const [at, setAt] = useState<{ top: number; left: number } | null>(null);
  const on = links.some((l) => l.label === active);
  const open = () => {
    anchor.current?.measureInWindow((x, y, _w, h) => setAt({ top: y + h, left: Math.max(Space.md, Math.min(x, width - MENU_WIDTH - Space.md)) }));
  };
  const go = (href: Href) => {
    setAt(null);
    router.push(href);
  };
  return (
    <View ref={anchor} collapsable={false} style={style}>
      <Tap label={`More sections: ${links.map((l) => l.label).join(', ')}`} onPress={open} style={s.more}>
        <MoreLabel textStyle={[textStyle, on && activeTextStyle]} />
        {on ? <View style={s.underline} /> : null}
      </Tap>
      <Modal visible={at !== null} transparent animationType="fade" onRequestClose={() => setAt(null)}>
        <Tap label="Close the menu" onPress={() => setAt(null)} style={StyleSheet.absoluteFill}>
          <View />
        </Tap>
        {at ? (
          <View style={[s.menu, at]} accessibilityRole="menu">
            {links.map((l) => {
              const here = l.label === active;
              return (
                <Tap key={l.label} role="link" label={l.label} selected={here} onPress={() => go(l.href)} style={[s.row, here && s.rowOn]} hoverStyle={s.rowHover}>
                  <Text style={[s.rowText, here && s.rowTextOn]}>{l.label}</Text>
                </Tap>
              );
            })}
          </View>
        ) : null}
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  label: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs },
  more: { height: '100%', justifyContent: 'center' },
  underline: { position: 'absolute', left: 0, right: 0, bottom: Space.sm, height: 2, backgroundColor: Maple.blue },
  menu: {
    position: 'absolute',
    width: MENU_WIDTH,
    paddingVertical: Space.xxs,
    borderRadius: Radii.card,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
    shadowColor: Maple.navy,
    shadowOpacity: 0.12,
    shadowRadius: Space.md,
    shadowOffset: { width: 0, height: Space.xxs },
    elevation: 6,
  },
  row: { minHeight: ControlHeight.touch, justifyContent: 'center', paddingHorizontal: Space.md },
  rowOn: { backgroundColor: Maple.blueSoft },
  rowHover: { backgroundColor: Maple.subtle },
  rowText: { ...TypeScale.nav, color: Maple.navy },
  rowTextOn: { color: Maple.blue, fontWeight: '600' },
});
