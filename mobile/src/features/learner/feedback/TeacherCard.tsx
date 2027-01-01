/** Who marked the work, their voice note and what they wrote. */
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { Badge } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { CountryFlag } from '@/features/learner/exams/directory/CountryFlag';
import { countryName, initials } from '@/lib/school/admin-me';

import type { MarkedPageData } from './marked';
import { VoiceNote } from './VoiceNote';
import { Words } from './Words';

const SEAL = 19;

/** The seal in blue with its tick in white. The name beside it says it aloud. */
function Verified() {
  return (
    <View style={styles.seal}>
      <Icon name="sealCheck" size={SEAL} color={Maple.blue} />
      <View style={styles.sealTick}>
        <Icon name="tick" size={11} color={Maple.white} strokeWidth={3} />
      </View>
    </View>
  );
}

export function TeacherCard({ work, phone }: { work: MarkedPageData; phone: boolean }) {
  const { teacher, voice, comment } = work;
  const country = teacher.country_code ? countryName(teacher.country_code) : '';
  const who = (
    <View style={styles.who}>
      <View style={styles.nameRow} accessible accessibilityLabel={teacher.verified ? `${teacher.name}, verified teacher` : teacher.name}>
        <Text style={styles.name}>{teacher.name}</Text>
        {teacher.verified ? <Verified /> : null}
      </View>
      <Text style={styles.role}>{teacher.role}</Text>
      {country ? (
        <View style={styles.country}>
          <View style={styles.flag}>
            <CountryFlag country={country} />
          </View>
          <Text style={styles.countryText}>{country}</Text>
        </View>
      ) : null}
    </View>
  );
  const words = (
    <>
      {voice ? <VoiceNote voice={voice} teacher={teacher.name} /> : null}
      <View>
        <Text style={styles.commentTitle} accessibilityRole="header">
          Teacher’s comment
        </Text>
        <Words text={comment || 'Your teacher marked this without a written comment.'} style={styles.comment} />
      </View>
      {work.quick_comments.length > 0 ? (
        <View style={styles.quick}>
          {work.quick_comments.map((said) => (
            <Badge key={said} label={said} tone="info" />
          ))}
        </View>
      ) : null}
      {work.change_reason ? (
        <View>
          <Text style={styles.commentTitle} accessibilityRole="header">
            Why your mark changed
          </Text>
          <Text style={styles.comment}>{work.change_reason}</Text>
        </View>
      ) : null}
    </>
  );
  const photo = (
    <View style={[styles.photo, phone && styles.photoPhone]}>
      {teacher.photo ? <Image source={teacher.photo} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="top" accessibilityLabel={teacher.name} /> : <Text aria-hidden style={styles.initials}>{initials(teacher.name)}</Text>}
    </View>
  );
  if (phone)
    return (
      <View style={[styles.card, styles.cardPhone]}>
        <View style={styles.top}>
          {photo}
          {who}
        </View>
        {words}
      </View>
    );
  return (
    <View style={styles.card}>
      {photo}
      <View style={[styles.side, voice && styles.sideFull]}>
        {who}
        {words}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flexGrow: 1, flexDirection: 'row', gap: Space.md, padding: Space.sm, paddingLeft: Space.md, borderRadius: Radii.card, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  cardPhone: { flexDirection: 'column', paddingLeft: Space.sm },
  top: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  photo: { width: 160, minHeight: 200, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.controlLarge, overflow: 'hidden', backgroundColor: Maple.blueSelected },
  photoPhone: { width: 88, minHeight: 104 },
  initials: { ...TypeScale.pageTitle, color: Maple.blue },
  side: { flex: 1, minWidth: 0, gap: Space.sm },
  sideFull: { justifyContent: 'space-between' },
  who: { flexShrink: 1, gap: 2 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  name: { ...TypeScale.lead, fontWeight: '700', color: Maple.navy },
  seal: { width: SEAL, height: SEAL },
  sealTick: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  role: { ...TypeScale.bodySecondary, color: Maple.body },
  country: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  flag: { width: 20 },
  countryText: { ...TypeScale.label, color: Maple.navy },
  commentTitle: { ...TypeScale.cardTitle, fontWeight: '700', color: Maple.navy },
  quick: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  comment: { ...TypeScale.meta, color: Maple.body },
});
