/**
 * Learner › Offline Learning Manager (`/learn/offline`).
 *
 * Connected directly to `api/internal/offline/offline.go`:
 * - Checks server status & Premium eligibility (`GET /api/v1/offline/status/`)
 * - Manages registered iOS/Android study devices (up to `max_devices`)
 * - Inspects, renews, and revokes signed offline book licenses
 */
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, EmptyState, ErrorText, Loading, Screen } from '@/components/ui';
import { BLUE, BODY, GREEN, LINE, MUTED, NAVY, RED, SOFT, WHITE } from '@/features/portal/tokens';
import { toast } from '@/lib/toast';
import { Maple } from '@/constants/maple';

import {
  useDeviceLicenses,
  useOfflineActions,
  useOfflineDevices,
  useOfflineStatus,
} from './offline-api';

function formatStamp(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function OfflineManager() {
  const status = useOfflineStatus();
  const canManage = Boolean(status.data?.enabled && status.data?.eligible);
  const devices = useOfflineDevices(canManage);
  const act = useOfflineActions();

  const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(null);
  const [deviceName, setDeviceName] = useState('');
  const [platform, setPlatform] = useState<'android' | 'ios'>('android');
  const [formErr, setFormErr] = useState<string | null>(null);

  const deviceList = devices.data ?? [];
  const effectiveDeviceId = selectedDeviceId ?? deviceList[0]?.id ?? null;
  const licenses = useDeviceLicenses(effectiveDeviceId, canManage);

  const onAddDevice = async () => {
    setFormErr(null);
    if (!deviceName.trim()) {
      setFormErr('Enter a name for your phone or tablet (for example, My Samsung Tablet).');
      return;
    }
    try {
      const created = await act.addDevice.mutateAsync({ name: deviceName.trim(), platform });
      toast(`${created.name} registered for offline reading.`);
      setDeviceName('');
      setSelectedDeviceId(created.id);
    } catch (e) {
      setFormErr(e instanceof Error ? e.message : 'Could not register device.');
    }
  };

  return (
    <Screen title="Offline Downloads">
      {status.isLoading ? (
        <Loading label="Checking offline learning status" />
      ) : status.isError || !status.data ? (
        <View style={styles.state}>
          <ErrorText
            message={status.error instanceof Error ? status.error.message : 'Could not load offline status.'}
          />
          <Button label="Try again" icon="sync" variant="secondary" onPress={() => void status.refetch()} />
        </View>
      ) : (
        <View style={styles.stack}>
          {/* Header summary */}
          <View style={styles.hero}>
            <View style={styles.heroText}>
              <Text style={styles.heroEyebrow}>OFFLINE LEARNING</Text>
              <Text style={styles.heroTitle}>Read textbooks without internet</Text>
              <Text style={styles.heroSub}>
                Save Maple Library books to up to {status.data.max_devices} phones or tablets and study offline for up to{' '}
                {Math.round(status.data.max_hours / 24)} days ({status.data.max_hours} hours) between check-ins.
              </Text>
            </View>
            <Button label="Browse Library" icon="library" variant="secondary" onPress={() => router.push('/learn/library' as never)} />
          </View>

          {/* Status cards */}
          <View style={styles.kpiRow}>
            <View style={[styles.kpiCard, { borderLeftColor: status.data.enabled ? GREEN : Maple.warning }]}>
              <Text style={styles.kpiLabel}>Service Status</Text>
              <Text style={styles.kpiValue}>{status.data.enabled ? 'Available' : 'Not Enabled'}</Text>
              <Text style={styles.kpiSub}>
                {status.data.enabled ? 'Signed Ed25519 book licences active' : 'Offline packaging is switched off on this server'}
              </Text>
            </View>
            <View style={[styles.kpiCard, { borderLeftColor: status.data.eligible ? GREEN : BLUE }]}>
              <Text style={styles.kpiLabel}>Eligibility</Text>
              <Text style={styles.kpiValue}>{status.data.eligible ? 'Premium Active' : 'Premium Feature'}</Text>
              <Text style={styles.kpiSub}>
                {status.data.premium_until
                  ? `Active until ${formatStamp(status.data.premium_until)}`
                  : status.data.reason === 'learners_only'
                    ? 'Available to learner accounts'
                    : 'Included with Maple Premium'}
              </Text>
            </View>
            <View style={[styles.kpiCard, { borderLeftColor: BLUE }]}>
              <Text style={styles.kpiLabel}>Registered Devices</Text>
              <Text style={styles.kpiValue}>
                {status.data.devices} / {status.data.max_devices}
              </Text>
              <Text style={styles.kpiSub}>Phones & tablets authorised</Text>
            </View>
          </View>

          {/* State 1: Feature off on server */}
          {!status.data.enabled ? (
            <View style={styles.card}>
              <EmptyState
                icon="download"
                title="Offline downloads are currently turned off"
                body="Your Maple server does not have offline book packaging enabled yet. You can still read all textbooks and notes online in the Digital Library."
              />
              <View style={styles.centerRow}>
                <Button label="Open Digital Library" icon="library" onPress={() => router.push('/learn/library' as never)} />
              </View>
            </View>
          ) : !status.data.eligible ? (
            /* State 2: Needs Premium */
            <View style={styles.card}>
              <EmptyState
                icon="sparkle"
                title={status.data.reason === 'learners_only' ? 'Learner accounts only' : 'Upgrade to Maple Premium for offline reading'}
                body={
                  status.data.reason === 'learners_only'
                    ? 'Offline book downloads are tied to learner subscriptions.'
                    : 'Maple Premium lets you save library books to up to 2 phones or tablets and study without mobile data.'
                }
              />
              {status.data.reason !== 'learners_only' ? (
                <View style={styles.centerRow}>
                  <Button
                    label="View Maple Plans"
                    icon="wallet"
                    onPress={() => router.push('/plans?need=premium' as never)}
                  />
                </View>
              ) : null}
            </View>
          ) : (
            /* State 3: Enabled & Eligible — full device & license manager */
            <View style={styles.stack}>
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Register a Study Device</Text>
                <Text style={styles.meta}>
                  Register your iOS or Android device so Maple can issue encrypted offline reading licences for it.
                </Text>
                <View style={styles.inlineRow}>
                  <TextInput
                    style={[styles.input, { flex: 1, minWidth: 220 }]}
                    value={deviceName}
                    onChangeText={setDeviceName}
                    placeholder="e.g. Grace's Android Tablet"
                    placeholderTextColor={MUTED}
                  />
                  <Pressable accessibilityRole="button" accessibilityState={{ selected: platform === 'android' }}
                    style={[styles.chip, platform === 'android' && styles.chipOn]}
                    onPress={() => setPlatform('android')}>
                    <Text style={[styles.chipText, platform === 'android' && styles.chipTextOn]}>Android</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" accessibilityState={{ selected: platform === 'ios' }}
                    style={[styles.chip, platform === 'ios' && styles.chipOn]}
                    onPress={() => setPlatform('ios')}>
                    <Text style={[styles.chipText, platform === 'ios' && styles.chipTextOn]}>iPhone / iPad</Text>
                  </Pressable>
                  <Button
                    label={act.addDevice.isPending ? 'Registering...' : 'Add Device'}
                    icon="plus"
                    onPress={() => void onAddDevice()}
                    disabled={act.addDevice.isPending}
                  />
                </View>
                {formErr ? <ErrorText message={formErr} /> : null}
              </View>

              <View style={styles.split}>
                <View style={[styles.card, { flex: 1, minWidth: 280 }]}>
                  <Text style={styles.cardTitle}>My Devices ({deviceList.length})</Text>
                  {devices.isLoading ? (
                    <Loading label="Loading devices" />
                  ) : deviceList.length === 0 ? (
                    <EmptyState
                      icon="phone"
                      title="No devices registered"
                      body="Add your phone or tablet above, then save books from the Digital Library."
                    />
                  ) : (
                    deviceList.map((d) => {
                      const on = effectiveDeviceId === d.id;
                      return (
                        <Pressable accessibilityRole="button" accessibilityState={{ selected: on }}
                          key={d.id}
                          style={[styles.deviceCard, on && styles.deviceCardOn]}
                          onPress={() => setSelectedDeviceId(d.id)}>
                          <View style={{ flex: 1, gap: 3 }}>
                            <View style={styles.titleLine}>
                              <Icon name="phone" size={16} color={BLUE} />
                              <Text style={styles.bold}>{d.name}</Text>
                              <View style={[styles.badge, { backgroundColor: SOFT }]}>
                                <Text style={[styles.badgeText, { color: NAVY }]}>{d.platform.toUpperCase()}</Text>
                              </View>
                            </View>
                            <Text style={styles.meta}>Last checked in: {formatStamp(d.last_seen_at)}</Text>
                          </View>
                          <View style={styles.inlineRow}>
                            <Button
                              label="Renew All"
                              variant="secondary"
                              onPress={() =>
                                void act.renewDevice
                                  .mutateAsync(d.id)
                                  .then(() => toast(`Renewed offline books on ${d.name}.`))
                                  .catch((err) => toast(err instanceof Error ? err.message : 'Could not renew device.'))
                              }
                            />
                            <Button
                              label="Remove"
                              variant="secondary"
                              onPress={() =>
                                void act.removeDevice
                                  .mutateAsync(d.id)
                                  .then(() => {
                                    toast(`${d.name} removed.`);
                                    if (selectedDeviceId === d.id) setSelectedDeviceId(null);
                                  })
                                  .catch((err) => toast(err instanceof Error ? err.message : 'Could not remove device.'))
                              }
                            />
                          </View>
                        </Pressable>
                      );
                    })
                  )}
                </View>

                <View style={[styles.card, { flex: 1.2, minWidth: 300 }]}>
                  <Text style={styles.cardTitle}>Saved Books on Selected Device</Text>
                  {!effectiveDeviceId ? (
                    <Text style={styles.meta}>Select a registered device to view its offline book licences.</Text>
                  ) : licenses.isLoading ? (
                    <Loading label="Loading saved books" />
                  ) : (licenses.data ?? []).length === 0 ? (
                    <EmptyState
                      icon="book"
                      title="No saved books on this device"
                      body="Open any book in the Maple Digital Library and save it for offline reading."
                    />
                  ) : (
                    (licenses.data ?? []).map((lic) => {
                      const active = lic.state === 'active';
                      return (
                        <View key={lic.id} style={styles.licRow}>
                          <View style={{ flex: 1, gap: 3 }}>
                            <View style={styles.titleLine}>
                              <Text style={styles.bold}>{lic.title}</Text>
                              <View
                                style={[
                                  styles.badge,
                                  { backgroundColor: active ? Maple.successSoft : Maple.errorSoft },
                                ]}>
                                <Text style={[styles.badgeText, { color: active ? GREEN : RED }]}>{lic.state}</Text>
                              </View>
                            </View>
                            <Text style={styles.meta}>Expires: {formatStamp(lic.expires_at)}</Text>
                          </View>
                          <View style={styles.inlineRow}>
                            <Button
                              label="Renew"
                              variant="secondary"
                              onPress={() =>
                                void act.renewLicense
                                  .mutateAsync(lic.id)
                                  .then(() => toast(`Renewed licence for ${lic.title}.`))
                                  .catch((err) => toast(err instanceof Error ? err.message : 'Could not renew licence.'))
                              }
                            />
                            <Button
                              label="Remove"
                              variant="secondary"
                              onPress={() =>
                                void act.revokeLicense
                                  .mutateAsync(lic.id)
                                  .then(() => toast(`Removed ${lic.title} from offline device.`))
                                  .catch((err) => toast(err instanceof Error ? err.message : 'Could not remove licence.'))
                              }
                            />
                          </View>
                        </View>
                      );
                    })
                  )}
                </View>
              </View>
            </View>
          )}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  state: { alignItems: 'flex-start', gap: 12, paddingVertical: 20 },
  stack: { gap: 16 },
  hero: {
    backgroundColor: NAVY,
    borderRadius: 14,
    padding: 20,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 14,
  },
  heroText: { flex: 1, minWidth: 240, gap: 6 },
  heroEyebrow: { fontSize: 11, fontWeight: '800', letterSpacing: 1, color: Maple.onBlueMuted },
  heroTitle: { fontSize: 22, fontWeight: '800', color: WHITE },
  heroSub: { fontSize: 14, color: Maple.onBlueMuted, lineHeight: 20 },
  kpiRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  kpiCard: {
    flex: 1,
    minWidth: 200,
    backgroundColor: WHITE,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: LINE,
    borderLeftWidth: 4,
    padding: 16,
    gap: 4,
  },
  kpiLabel: { fontSize: 12, fontWeight: '700', color: MUTED, textTransform: 'uppercase' },
  kpiValue: { fontSize: 20, fontWeight: '800', color: NAVY },
  kpiSub: { fontSize: 12, color: BODY },
  card: {
    backgroundColor: WHITE,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: LINE,
    padding: 16,
    gap: 12,
  },
  cardTitle: { fontSize: 16, fontWeight: '800', color: NAVY },
  centerRow: { flexDirection: 'row', justifyContent: 'center' },
  inlineRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  input: {
    borderWidth: 1,
    borderColor: LINE,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: NAVY,
    backgroundColor: WHITE,
  },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, borderWidth: 1, borderColor: LINE, backgroundColor: WHITE },
  chipOn: { borderColor: BLUE, backgroundColor: Maple.blueSoft },
  chipText: { fontSize: 12, fontWeight: '600', color: BODY },
  chipTextOn: { color: BLUE, fontWeight: '700' },
  split: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, alignItems: 'flex-start' },
  deviceCard: {
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: LINE,
    backgroundColor: WHITE,
    gap: 10,
  },
  deviceCardOn: { borderColor: BLUE, backgroundColor: Maple.subtle },
  licRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: LINE,
  },
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  badgeText: { fontSize: 11, fontWeight: '700' },
  bold: { fontSize: 14, fontWeight: '700', color: NAVY },
  meta: { fontSize: 12, color: MUTED },
});
