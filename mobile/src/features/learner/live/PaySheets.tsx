/** The hub's booking sheets: a Homework Rescue that starts now, and a place in a tutoring session a teacher scheduled. */
import { type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { Image, type Picture } from '@/components/picture';
import { Modal } from '@/components/ui/Modal';
import { Maple } from '@/constants/maple';
import { Overlay } from '@/constants/palette';
import { formatMoney } from '@/lib/finance/fees';
import { clock12, dayParts } from '@/lib/live-hub';

import { BLUE, BODY, INK } from './HubSchedule';
import type { Hub, HubState } from './useLiveHub';

const ugx = (n: number) => formatMoney(n, 'UGX');

const PAY_METHODS = [
  ['mtn_momo', 'MTN MoMo'],
  ['airtel_money', 'Airtel Money'],
] as const;

/** What is being paid for: its title, who teaches it, and the facts to check before paying. */
interface PaySheetProps {
  title: string;
  photo: Picture;
  name: string;
  sub: string;
  meta?: ReactNode;
  rows: readonly (readonly [string, string])[];
  priceUGX: number;
  s: HubState;
  onClose: () => void;
  onConfirm: () => void;
}

/** The sheet's card: the session and the mobile money that pays for it there and then. */
function PaySheet({ title, photo, name, sub, meta, rows, priceUGX, s, onClose, onConfirm }: PaySheetProps) {
  const off = s.paying || s.pay.phone.trim() === '';
  return (
    <Pressable style={styles.sheet} accessibilityRole="none">
      <Text style={styles.sheetTitle}>{title}</Text>
      <View style={styles.sheetTutor}>
        <Image decorative source={photo} style={styles.sheetPhoto} contentFit="cover" />
        <View style={styles.flex}>
          <Text style={styles.name}>{name}</Text>
          <Text style={styles.sub}>{sub}</Text>
          {meta}
        </View>
      </View>
      {rows.map(([k, v]) => (
        <View key={k} style={styles.sheetRow}>
          <Text style={styles.sheetKey}>{k}</Text>
          <Text style={styles.sheetValue}>{v}</Text>
        </View>
      ))}
      <View style={styles.sheetRow}>
        <Text style={styles.sheetKey}>Pay with</Text>
        <View style={styles.payMethods} accessibilityRole="radiogroup">
          {PAY_METHODS.map(([m, label]) => (
            <Pressable key={m} style={[styles.payMethod, s.pay.method === m && styles.payMethodOn]} onPress={() => s.setPay({ ...s.pay, method: m })} accessibilityRole="radio" accessibilityState={{ checked: s.pay.method === m }}>
              <Text style={[styles.sheetValue, s.pay.method === m && styles.payMethodTextOn]}>{label}</Text>
            </Pressable>
          ))}
        </View>
      </View>
      <View style={styles.sheetRow}>
        <Text style={styles.sheetKey}>Number</Text>
        <TextInput
          style={[styles.sheetValue, styles.payPhone]}
          value={s.pay.phone}
          onChangeText={(phone) => s.setPay({ ...s.pay, phone })}
          placeholder="+256 772 000 111"
          placeholderTextColor={BODY}
          keyboardType="phone-pad"
          accessibilityLabel="Mobile Money number that pays"
        />
      </View>
      <Pressable style={[styles.confirm, s.pay.phone.trim() === '' && styles.confirmOff]} onPress={onConfirm} disabled={off} accessibilityRole="button" accessibilityState={{ disabled: off, busy: s.paying }}>
        <Text style={styles.confirmText}>{`Confirm and pay ${ugx(priceUGX)}`}</Text>
      </Pressable>
      <Pressable style={styles.cancel} onPress={onClose} accessibilityRole="button">
        <Text style={styles.linkText}>Not now</Text>
      </Pressable>
    </Pressable>
  );
}

function SheetModal({ visible, onClose, label, children }: { visible: boolean; onClose: () => void; label: string; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={[styles.scrim, { paddingBottom: insets.bottom + 16 }]} onPress={onClose} accessibilityLabel={label}>
        {children}
      </Pressable>
    </Modal>
  );
}

/** Confirms a rescue booking: tutor, length, price, and the mobile money that pays for it there and then. */
export function BookingSheet({ hub, s }: { hub: Hub; s: HubState }) {
  const t = s.booking;
  const close = () => s.setBooking(null);
  return (
    <SheetModal visible={t != null} onClose={close} label="Close booking">
      {t ? (
        <PaySheet
          title={`Book a ${hub.sessionMinutes}-min Homework Rescue`}
          photo={t.photo}
          name={t.name}
          sub={`${t.subject} • ${t.levels}`}
          meta={
            <View style={styles.meta}>
              <Icon name="star" size={12} color={Maple.warning} />
              <Text style={styles.metaText}>{`${t.rating} (${t.reviews} reviews) • Online now`}</Text>
            </View>
          }
          rows={[
            ['Session', `${hub.sessionMinutes} minutes, starts now`],
            ['Price', ugx(t.priceUGX)],
          ]}
          priceUGX={t.priceUGX}
          s={s}
          onClose={close}
          onConfirm={() => void s.book(t)}
        />
      ) : null}
    </SheetModal>
  );
}

/** Enrols in a tutoring session a teacher scheduled: when it is, the places left, its price and how to pay. */
export function EnrolSheet({ s }: { s: HubState }) {
  const x = s.enrolling;
  const offer = x?.offer;
  const close = () => s.setEnrolling(null);
  return (
    <SheetModal visible={offer != null} onClose={close} label="Close enrolment">
      {x && offer ? (
        <PaySheet
          title={`Enrol in ${x.title}`}
          photo={offer.photo}
          name={x.teacher}
          sub={offer.subject}
          rows={[
            ['When', `${dayParts(x.day).long}, ${clock12(x.start)}`],
            ['Session', `${offer.minutes} minutes`],
            ['Places', x.context],
            ['Price', ugx(offer.priceUGX)],
          ]}
          priceUGX={offer.priceUGX}
          s={s}
          onClose={close}
          onConfirm={() => void s.enrol(x)}
        />
      ) : null}
    </SheetModal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  name: { marginTop: 8, fontSize: 14, fontWeight: '700', color: INK },
  sub: { marginTop: 3, fontSize: 12.5, color: BODY },
  linkText: { fontSize: 12.5, color: BLUE },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 6 },
  metaText: { flexShrink: 1, fontSize: 11.5, color: BODY },
  scrim: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 16, backgroundColor: Overlay.tint080C14A55 },
  sheet: { width: '100%', maxWidth: 420, padding: 20, borderRadius: 14, backgroundColor: Maple.surface },
  sheetTitle: { fontSize: 17, fontWeight: '700', color: INK },
  sheetTutor: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 14, marginBottom: 8 },
  sheetPhoto: { width: 64, height: 64, borderRadius: 32 },
  sheetRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 10, borderTopWidth: 1, borderTopColor: Maple.border },
  sheetKey: { fontSize: 13, color: BODY },
  sheetValue: { fontSize: 13, fontWeight: '600', color: INK },
  confirmOff: { opacity: 0.5 },
  payMethods: { flexDirection: 'row', gap: 6 },
  payMethod: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 4, borderWidth: 1, borderColor: Maple.border },
  payMethodOn: { borderColor: Maple.blue, backgroundColor: Maple.blueSelected },
  payMethodTextOn: { color: Maple.blue },
  payPhone: { minWidth: 150, textAlign: 'right', paddingVertical: 0 },
  confirm: { height: 46, alignItems: 'center', justifyContent: 'center', marginTop: 12, borderRadius: 8, backgroundColor: Maple.blue },
  confirmText: { fontSize: 15, fontWeight: '600', color: Maple.surface },
  cancel: { height: 40, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
});
