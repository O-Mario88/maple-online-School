/** The heading of a Video Lessons tab: the play mark, its name and what it is for, with the page's photo on a laptop. */
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image, type Picture } from '@/components/picture';
import { PageTitle, usePageTitle } from '@/components/ui';
import { Maple } from '@/constants/maple';
import { Overlay } from '@/constants/palette';
import { L } from '@/features/learner/frame/LightFrame';
import { PAGE_TITLE } from '@/lib/fonts/type';

export function VideoHead({ hero = null, title, sub, phone = false }: { hero?: Picture | null; title: string; sub: string; phone?: boolean }) {
  const titleType = usePageTitle();
  if (phone) {
    return (
      <View style={s.headP}>
        <View style={[s.icon, s.iconP]}>
          <Icon name="playFill" size={22} color={L.blue} />
        </View>
        <View style={s.words}>
          <Text style={[s.titleP, titleType]} {...PAGE_TITLE}>
            {title}
          </Text>
          <Text style={s.subP}>{sub}</Text>
        </View>
      </View>
    );
  }
  return (
    <>
      {hero ? (
        <View style={s.photo} pointerEvents="none">
          <Image decorative source={hero} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="right" />
          <LinearGradient colors={[L.canvas, Overlay.tintF6F8FDA0]} start={{ x: 0, y: 0.5 }} end={{ x: 0.45, y: 0.5 }} style={StyleSheet.absoluteFill} />
        </View>
      ) : null}
      <View style={s.head}>
        <View style={s.icon}>
          <Icon name="playFill" size={28} color={L.blue} />
        </View>
        <View>
          <PageTitle style={s.title}>{title}</PageTitle>
          <Text style={s.sub}>{sub}</Text>
        </View>
      </View>
    </>
  );
}

const s = StyleSheet.create({
  photo: { position: 'absolute', top: 0, right: -16, width: 500, height: 168, overflow: 'hidden' },
  head: { height: 92, flexDirection: 'row', alignItems: 'flex-start', gap: 20 },
  icon: { width: 57, height: 57, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: Maple.blueSelected },
  title: { fontSize: 36, lineHeight: 42, fontWeight: '700', color: L.navy },
  sub: { marginTop: 6, fontSize: 16, color: L.body },
  headP: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconP: { width: 46, height: 46 },
  words: { flex: 1, minWidth: 0 },
  titleP: { fontSize: 24, lineHeight: 30, fontWeight: '700', color: L.navy },
  subP: { fontSize: 13.5, color: L.body },
});
