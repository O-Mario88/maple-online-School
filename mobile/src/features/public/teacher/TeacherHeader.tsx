import { Image } from '@/components/picture';
import * as Linking from 'expo-linking';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { Pressable, Share, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { lengthSeconds, VideoSheet } from '@/features/shared/VideoSheet';
import { DIRECT_REF } from '@/lib/booking';
import { mockData } from '@/lib/mock';
import { useTeacherOnline } from '@/lib/presence';

import { Brand, CARD_SHADOW } from '../palette';
import { useTeacherFollow } from './follow';

import { MessageSheet } from './MessageSheet';
import { firstName } from './TeacherOverview';
import type { TeacherPage } from './types';
import { Maple } from '@/constants/maple';
import { Overlay } from '@/constants/palette';

const HERO_HEIGHT = 250;
const PHOTO_SHARE = '44%';

/**
 * The hero of Edwin's mockup (18 Dec 2026): the profile photo, the name with the verified tick and Online now,
 * the title, the headline figures, Message, Follow and Share; the teacher's photo fills the right with Watch
 * intro on it. On a phone the photo sits on top and the rest stacks under it.
 */
export function TeacherHeader({ t, wide }: { t: TeacherPage; wide: boolean }) {
  const follow = useTeacherFollow(t.handle, mockData() == null);
  const online = useTeacherOnline(t.handle, t.online === true, mockData() == null);
  const [shared, setShared] = useState(false);
  const [watching, setWatching] = useState(false);
  const [writing, setWriting] = useState(false);
  const intro = t.introLength;
  const canFollow = t.canFollow !== false;
  const canMessage = t.canMessage !== false;
  const first = firstName(t.name);

  // Sharing always sends the direct link, so bookings through it are commission-free.
  const share = async () => {
    const url = Linking.createURL(`/@${t.handle}`, { queryParams: { ref: DIRECT_REF } });
    try {
      await Share.share({ message: `Book a lesson with ${t.name} on Maple: ${url}`, url });
      setShared(true);
    } catch {
      setShared(false);
    }
  };

  // The sample plays its intro in the page's player; a real teacher's video opens at its own address.
  const watch = () => {
    if (intro) setWatching(true);
    else if (t.introUrl) void Linking.openURL(t.introUrl);
  };

  const photo = t.bannerPhoto ? (
    <View style={[styles.photo, wide ? styles.photoWide : styles.photoNarrow]}>
      <Image decorative source={t.bannerPhoto} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="center" />
      {wide ? <LinearGradient colors={[Maple.blueSoft, 'transparent']} start={{ x: 0, y: 0.5 }} end={{ x: 0.3, y: 0.5 }} style={StyleSheet.absoluteFill} /> : null}
      {intro || t.introUrl ? (
        <Pressable style={styles.intro} accessibilityRole="button" accessibilityLabel={intro ? `Watch ${t.name}'s introduction, ${intro}` : `Watch ${t.name}'s introduction`} onPress={watch}>
          <View style={styles.introPlay}>
            <Icon name="playFill" size={12} color={Brand.ink} />
          </View>
          <Text style={styles.introText}>{intro ? `Watch intro  ·  ${intro}` : 'Watch intro'}</Text>
        </Pressable>
      ) : null}
    </View>
  ) : null;

  return (
    <View>
      {intro ? <VideoSheet visible={watching} poster={t.bannerPhoto} title={`${t.name}: introduction`} seconds={lengthSeconds(intro)} onClose={() => setWatching(false)} /> : null}
      {canMessage ? <MessageSheet teacher={t.name} handle={t.handle} live={mockData() == null} visible={writing} onClose={() => setWriting(false)} /> : null}
      <LinearGradient colors={[Maple.blueSoft, Brand.canvas]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.hero, wide && styles.heroWide]}>
        {wide ? photo : null}
        {wide ? null : photo}
        <View style={[styles.identity, wide && styles.identityWide]}>
          <View style={[styles.avatar, !wide && styles.avatarNarrow]}>
            {t.avatar ? <Image source={t.avatar} style={styles.fill} contentFit="cover" accessibilityLabel={t.name} /> : <Icon name="person" size={64} color={Brand.muted} />}
          </View>
          <View style={styles.details}>
            <View style={styles.nameRow}>
              <Text style={[styles.name, !wide && styles.nameNarrow]} accessibilityRole="header">
                {t.name}
              </Text>
              <View style={styles.verified} accessible accessibilityLabel="Verified by Maple">
                <Icon name="tick" size={16} color={Brand.surface} strokeWidth={3} />
              </View>
              {online ? (
                <View style={styles.online}>
                  <View style={styles.onlineDot} />
                  <Text style={styles.onlineText}>Online now</Text>
                </View>
              ) : null}
            </View>
            <Text style={styles.title}>{t.title}</Text>
            <View style={styles.stats}>
              {t.stats.map((s, i) => (
                <View key={s.label} style={[styles.stat, i > 0 && styles.statRule]}>
                  <Icon name={s.icon} size={24} color={s.icon === 'star' ? Brand.amber : Brand.body} />
                  <View>
                    <Text style={styles.statValue}>{s.value}</Text>
                    <Text style={styles.statLabel}>{s.label}</Text>
                  </View>
                </View>
              ))}
            </View>
            <View style={styles.actions}>
              {canMessage ? (
                <Pressable style={styles.primary} accessibilityRole="button" onPress={() => setWriting(true)}>
                  <Icon name="chatBubble" size={18} color={Brand.surface} />
                  <Text style={styles.primaryText}>{`Message ${first}`}</Text>
                </Pressable>
              ) : null}
              {canFollow ? (
                <Pressable style={styles.ghost} onPress={() => void follow.toggle()} accessibilityRole="button" accessibilityState={{ selected: follow.following }}>
                  <Icon name={follow.following ? 'heartFill' : 'heart'} size={18} color={follow.following ? Brand.live : Brand.ink} />
                  <Text style={styles.ghostText}>{follow.following ? 'Following' : 'Follow'}</Text>
                </Pressable>
              ) : null}
              <Pressable style={styles.ghost} onPress={share} accessibilityRole="button" accessibilityLabel="Share this page">
                <Icon name="shareNodes" size={18} color={Brand.ink} />
                <Text style={styles.ghostText}>{shared ? 'Link shared' : 'Share'}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </LinearGradient>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { width: '100%', height: '100%' },
  hero: { overflow: 'hidden' },
  heroWide: { minHeight: HERO_HEIGHT, justifyContent: 'center' },
  photo: { overflow: 'hidden' },
  photoWide: { position: 'absolute', top: 0, right: 0, bottom: 0, width: PHOTO_SHARE },
  photoNarrow: { height: 220 },
  intro: { position: 'absolute', right: 30, bottom: 20, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 7, paddingLeft: 8, paddingRight: 16, borderRadius: 12, borderWidth: 1, borderColor: Overlay.whiteA25, backgroundColor: Overlay.tint0B1424A60 },
  introPlay: { width: 26, height: 26, borderRadius: 13, backgroundColor: Brand.surface, alignItems: 'center', justifyContent: 'center' },
  introText: { fontSize: 15, fontWeight: '700', color: Brand.surface },
  identity: { gap: 16, padding: 20 },
  identityWide: { flexDirection: 'row', alignItems: 'center', gap: 22, paddingVertical: 24, paddingLeft: 70, paddingRight: 20, maxWidth: '58%' },
  avatar: { width: 160, height: 160, borderRadius: 80, borderWidth: 5, borderColor: Brand.surface, backgroundColor: Brand.canvas, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', ...CARD_SHADOW },
  avatarNarrow: { width: 120, height: 120, borderRadius: 60, marginTop: -80 },
  details: { flexShrink: 1, gap: 8 },
  nameRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: 10, rowGap: 6 },
  name: { fontSize: 40, fontWeight: '800', color: Brand.ink, letterSpacing: -1 },
  nameNarrow: { fontSize: 30 },
  verified: { width: 28, height: 28, borderRadius: 14, backgroundColor: Brand.blue, alignItems: 'center', justifyContent: 'center' },
  online: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 11, paddingVertical: 4, borderRadius: 999, borderWidth: 1, borderColor: Brand.greenSoft, backgroundColor: Brand.greenSoft },
  onlineDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: Brand.green },
  onlineText: { fontSize: 13, fontWeight: '600', color: Brand.green },
  title: { fontSize: 18, color: Brand.body },
  stats: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 10, marginTop: 6 },
  stat: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingRight: 18 },
  statRule: { paddingLeft: 18, borderLeftWidth: 1, borderLeftColor: Brand.line },
  statValue: { fontSize: 17, fontWeight: '800', color: Brand.ink },
  statLabel: { fontSize: 13, color: Brand.body },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 10 },
  primary: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 40, paddingHorizontal: 20, borderRadius: 8, backgroundColor: Brand.blue },
  primaryText: { fontSize: 16, fontWeight: '600', color: Brand.surface },
  ghost: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 40, paddingHorizontal: 20, borderRadius: 8, borderWidth: 1, borderColor: Brand.line, backgroundColor: Brand.surface },
  ghostText: { fontSize: 16, fontWeight: '600', color: Brand.ink },
});
