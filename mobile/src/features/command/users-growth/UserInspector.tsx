/** The account beside (or under) the directory: who they are, how they sign in, where they belong and what happened. */
import { type Href, router } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { Tap } from '@/components/ui';
import { Growth, Maple, Radii, Space } from '@/constants/maple';
import { Card } from '@/features/portal/PortalParts';
import { API_URL } from '@/lib/api/client';
import { copyText } from '@/lib/copy-text';
import type { IconName } from '@/lib/icons';

import { InitialsDot, personName, StatusChip } from './marks';
import { PickMenu } from './PickMenu';
import { clock, countryName, dayYear, devicesText, latestChange, type Person, planName, ROLE_NAMES, shortSchool, stamp, trailStamp } from './usersGrowth';

export type Sheet = 'access' | 'trail' | 'details';
const SUBSCRIPTIONS = '/command/finance/subscriptions';
const DATA_REQUESTS = '/command/security/data-requests';
const go = (href: string) => router.push(href as Href);

const MENU: readonly { key: string; label: string; icon: IconName }[] = [
  { key: 'details', label: 'Account details', icon: 'idCard' },
  { key: 'trail', label: 'View audit trail', icon: 'doc' },
  { key: 'requests', label: 'Data requests', icon: 'database' },
];

const photoOf = (p: Person) => p.photo ?? (p.photo_url ? { uri: `${API_URL}${p.photo_url}` } : null);

function VerifiedPill({ p, plain }: { p: Person; plain?: boolean }) {
  const ink = p.email_verified ? Growth.mintText : Growth.amberText;
  return (
    <View style={[s.pill, { backgroundColor: p.email_verified ? Growth.mint : Growth.amberTint }]}>
      {plain ? null : <Icon name={p.email_verified ? 'shield' : 'alert'} size={14} color={ink} />}
      <Text style={[s.pillText, { color: ink }]}>{p.email_verified ? 'Verified' : 'Not verified'}</Text>
    </View>
  );
}

function Fact({ icon, label, children }: { icon: IconName; label: string; children: ReactNode }) {
  return (
    <View style={s.fact}>
      <Icon name={icon} size={18} color={Maple.navy} />
      <Text style={s.factLabel}>{label}</Text>
      <View style={s.fill}>{children}</View>
    </View>
  );
}

/** A copy button that says when it has copied. */
function CopyId({ id }: { id: string }) {
  const [said, setSaid] = useState('');
  const copy = async () => setSaid((await copyText(id)) ? 'Copied' : 'Couldn’t copy');
  return (
    <View style={s.id}>
      <Text style={s.text}>{`ID: ${id}`}</Text>
      <Tap label={`Copy ${id}`} onPress={() => void copy()} hoverStyle={s.fade}>
        <Icon name="copy" size={15} color={Maple.navy} />
      </Tap>
      <Text style={s.quiet} accessibilityLiveRegion="polite">
        {said}
      </Text>
    </View>
  );
}

function billingLine(p: Person): string {
  if (p.billing.trial_ends) return `Free month ends ${dayYear(p.billing.trial_ends)}`;
  if (p.billing.billing) return `Billed ${p.billing.billing.toLowerCase()}`;
  return p.plan === 'free' ? 'Nothing billed' : 'Billing not recorded';
}
const paidUp = (p: Person) => p.plan === 'school' || p.plan === 'premium' || p.plan === 'trial';

function Head({ p, onSheet }: { p: Person; onSheet: (sheet: Sheet) => void }) {
  const photo = photoOf(p);
  return (
    <View style={s.head}>
      {photo ? <Image source={photo} style={s.photo} contentFit="cover" accessibilityLabel={`Photo of ${personName(p)}`} /> : <InitialsDot id={p.id} name={personName(p)} size={86} />}
      <View style={s.fill}>
        <View style={s.nameRow}>
          <Text style={[s.name, s.fill]} accessibilityRole="header">
            {personName(p)}
          </Text>
          <PickMenu label="More about this account" picks={MENU} onPick={(k) => (k === 'requests' ? go(DATA_REQUESTS) : onSheet(k as Sheet))}>
            <View style={s.dots}>
              <Icon name="more" size={20} color={Maple.navy} />
            </View>
          </PickMenu>
        </View>
        <View style={s.pills}>
          <View style={[s.pill, s.rolePill]}>
            <Icon name="user" size={14} color={Maple.navy} />
            <Text style={s.pillText}>{ROLE_NAMES[p.role]}</Text>
          </View>
          <VerifiedPill p={p} />
        </View>
        <Text style={s.text} numberOfLines={1}>
          {p.email}
        </Text>
        <CopyId id={p.ref} />
      </View>
    </View>
  );
}

/** Why the account is held up, when it is. */
function Held({ p }: { p: Person }) {
  const why = p.status === 'suspended' ? p.suspend_reason : p.flag_reason;
  if (!why && !p.admin_request) return null;
  return (
    <View style={s.held}>
      {why ? (
        <View style={s.heldRow}>
          <StatusChip status={p.status} />
          <Text style={[s.text, s.fill]}>{why}</Text>
        </View>
      ) : null}
      {p.admin_request ? <Text style={s.text}>{`${p.admin_request.by || 'An admin'} asked to ${p.admin_request.make_admin ? 'make them a Maple admin' : 'remove their admin access'}: ${p.admin_request.reason}`}</Text> : null}
    </View>
  );
}

function Block({ icon, title, onPress, spoken, children }: { icon: IconName; title: string; onPress: () => void; spoken: string; children: ReactNode }) {
  return (
    <Tap label={spoken} onPress={onPress} style={[s.block, s.line]} hoverStyle={s.hover}>
      <Icon name={icon} size={22} color={Maple.navy} />
      <View style={s.fill}>
        <Text style={s.blockTitle}>{title}</Text>
        {children}
      </View>
      <Icon name="chevronRight" size={18} color={Maple.navy} />
    </Tap>
  );
}

function Trail({ p, onAll }: { p: Person; onAll: () => void }) {
  return (
    <View style={[s.section, s.line]}>
      <View style={s.sectionHead}>
        <Icon name="doc" size={21} color={Maple.navy} />
        <Text style={[s.blockTitle, s.fill]}>Recent audit trail</Text>
        <Tap role="link" label="View all of the audit trail" onPress={onAll} hoverStyle={s.fade}>
          <Text style={s.link}>View all</Text>
        </Tap>
      </View>
      {p.events.length === 0 ? <Text style={s.quiet}>Nothing recorded yet.</Text> : null}
      {p.events.map((e, i) => (
        <View key={`${e.at}-${e.action}`} style={s.event}>
          <View style={s.eventMark}>
            <View style={s.eventDot} />
            {i < p.events.length - 1 ? <View style={s.eventLine} /> : null}
          </View>
          <Text style={[s.eventText, s.fill]} numberOfLines={2}>
            {e.action}
          </Text>
          <Text style={s.eventAt}>{trailStamp(e.at)}</Text>
        </View>
      ))}
    </View>
  );
}

export function DeskInspector({ p, onSheet }: { p: Person | null; onSheet: (sheet: Sheet) => void }) {
  if (!p) {
    return (
      <Card style={s.panel}>
        <Text style={s.quiet}>Open an account from the directory to see it here.</Text>
      </Card>
    );
  }
  const school = p.schools[0];
  const requests = p.data_requests.length;
  return (
    <Card style={s.panel}>
      <Head p={p} onSheet={onSheet} />
      <Held p={p} />
      <View style={[s.facts, s.line]}>
        <Fact icon="shield" label="MFA">
          <View style={[s.pill, s.mfa, { backgroundColor: p.mfa ? Growth.mint : Growth.chip }]}>
            <Icon name={p.mfa ? 'check' : 'minus'} size={14} color={p.mfa ? Growth.mintText : Maple.secondary} />
            <Text style={[s.pillText, { color: p.mfa ? Growth.mintText : Maple.secondary }]}>{p.mfa ? 'Enabled' : 'Off'}</Text>
          </View>
        </Fact>
        <View style={s.line} />
        <Fact icon="clock" label="Last sign-in">
          <Text style={s.text}>{p.last_sign_in ? stamp(p.last_sign_in) : 'Never'}</Text>
        </Fact>
        <View style={s.line} />
        <Fact icon="screen" label="Devices">
          <Text style={s.text}>{devicesText(p.devices)}</Text>
        </Fact>
      </View>
      <Block icon="campus" title="School membership" spoken="School membership and family. See all of it" onPress={() => onSheet('details')}>
        {school ? (
          <>
            <View style={s.schoolRow}>
              <Text style={[s.text, s.school]}>{school.name}</Text>
              {school.primary ? (
                <View style={[s.pill, s.primary]}>
                  <Text style={[s.pillText, { color: Growth.mintText }]}>Primary</Text>
                </View>
              ) : null}
            </View>
            <Text style={s.quiet}>{[school.town, countryName(school.country)].filter(Boolean).join(', ')}</Text>
          </>
        ) : (
          <Text style={s.text}>{p.school || 'Not in a school'}</Text>
        )}
      </Block>
      <Block icon="layers" title="Billing plan" spoken="Billing plan. Open Subscriptions" onPress={() => go(SUBSCRIPTIONS)}>
        <Text style={s.text}>{`${planName(p)}${p.plan === 'school' ? ' (Institution)' : ''}`}</Text>
        <View style={s.billing}>
          <Text style={s.quiet}>{billingLine(p)}</Text>
          {paidUp(p) ? (
            <>
              <Text aria-hidden style={s.quiet}>·</Text>
              <View style={[s.pill, s.primary]}>
                <View style={s.activeDot} />
                <Text style={[s.pillText, { color: Growth.mintText }]}>Active</Text>
              </View>
            </>
          ) : null}
        </View>
      </Block>
      <Trail p={p} onAll={() => onSheet('trail')} />
      <View style={[s.section, s.line]}>
        <View style={s.sectionHead}>
          <Icon name="database" size={21} color={Maple.navy} />
          <Text style={s.blockTitle}>Data requests</Text>
        </View>
        <Tap role="link" label={requests ? `${requests} open data requests. Open Data Requests` : 'No open requests. Open Data Requests'} onPress={() => go(DATA_REQUESTS)} style={[s.requests, requests > 0 && s.requestsOpen]} hoverStyle={s.fade}>
          <Icon name={requests ? 'alert' : 'check'} size={18} color={requests ? Growth.amberText : Growth.mintText} />
          <Text style={s.text}>{requests ? `${requests} open: ${p.data_requests.join(', ')}` : 'No open requests'}</Text>
        </Tap>
      </View>
      <View style={[s.section, s.line, s.last]}>
        <Tap label="Manage access" onPress={() => onSheet('access')} style={s.manage} hoverStyle={s.manageHover}>
          <Icon name="lock" size={18} color={Maple.white} />
          <Text style={s.manageText}>Manage access</Text>
        </Tap>
        <View style={s.reason}>
          <Icon name="info" size={18} color={Growth.amberText} />
          <Text style={[s.reasonText, s.fill]}>
            <Text style={s.strong}>Reason required: </Text>
            Provide a short reason for this access change (audited).
          </Text>
        </View>
      </View>
    </Card>
  );
}

function PhoneFact({ title, sub, first, children }: { title: string; sub: string; first?: boolean; children: ReactNode }) {
  return (
    <View style={[s.phoneFact, !first && s.line]}>
      <View style={s.fill}>
        <Text style={s.phoneTitle}>{title}</Text>
        <Text style={s.quiet}>{sub}</Text>
      </View>
      {children}
    </View>
  );
}

export function PhoneInspector({ p, onSheet }: { p: Person | null; onSheet: (sheet: Sheet) => void }) {
  if (!p) return null;
  const requests = p.data_requests.length;
  return (
    <Card style={s.phoneCard}>
      <View style={s.phoneHead}>
        <Text style={s.phoneName} accessibilityRole="header">
          {personName(p)}
        </Text>
        <VerifiedPill p={p} plain />
        {p.status === 'active' || p.status === 'pending' ? null : <StatusChip status={p.status} />}
      </View>
      <Held p={p} />
      <PhoneFact first title={p.mfa ? 'MFA enabled' : 'MFA off'} sub={`Last sign-in · ${p.last_sign_in ? clock(p.last_sign_in) : 'never'}`}>
        <Text style={s.phoneTitle}>{`${p.devices.length} ${p.devices.length === 1 ? 'device' : 'devices'}`}</Text>
      </PhoneFact>
      <PhoneFact title={shortSchool(p.school)} sub={`${ROLE_NAMES[p.role]} · ${countryName(p.country)}`}>
        <Text style={s.phoneTitle}>{planName(p)}</Text>
      </PhoneFact>
      <PhoneFact title="Recent audit trail" sub={latestChange(p)}>
        <Tap label="View all of the audit trail" onPress={() => onSheet('trail')} style={s.outline} hoverStyle={s.hover}>
          <Text style={s.outlineText}>View all</Text>
        </Tap>
      </PhoneFact>
      <View style={[s.phoneActions, s.line]}>
        <Tap label={`Data requests${requests ? `, ${requests} open` : ''}`} onPress={() => go(DATA_REQUESTS)} style={s.outline} hoverStyle={s.hover}>
          <Text style={s.outlineText}>{`Data requests${requests ? ` (${requests})` : ''}`}</Text>
        </Tap>
        <Tap label="Manage access" onPress={() => onSheet('access')} style={s.phoneManage} hoverStyle={s.manageHover}>
          <Text style={s.phoneManageText}>Manage access</Text>
        </Tap>
      </View>
      <Text style={s.quiet}>Access changes require a reason and are logged.</Text>
    </Card>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  school: { flexShrink: 1, fontSize: 12 },
  fade: { opacity: 0.65 },
  hover: { backgroundColor: Maple.subtle },
  line: { borderTopWidth: 1, borderTopColor: Maple.border },
  text: { fontSize: 12.5, lineHeight: 19, color: Maple.navy },
  quiet: { fontSize: 12.5, lineHeight: 18, color: Maple.secondary },
  strong: { fontWeight: '700' },
  panel: { width: 342, padding: Space.md, borderRadius: Radii.card },
  head: { flexDirection: 'row', gap: Space.md, paddingBottom: Space.lg },
  photo: { width: 86, height: 86, borderRadius: 43 },
  nameRow: { flexDirection: 'row', alignItems: 'center' },
  name: { fontSize: 20, lineHeight: 26, fontWeight: '700', color: Maple.navy, letterSpacing: -0.3 },
  dots: { width: 26, height: 28, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '90deg' }] },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, paddingVertical: 3 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 21, paddingHorizontal: 8, borderRadius: 6 },
  pillText: { fontSize: 12.5, lineHeight: 17, fontWeight: '500', color: Maple.navy },
  rolePill: { backgroundColor: Growth.avatarsPhone[0] },
  id: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  held: { gap: Space.xs, padding: Space.sm, marginBottom: Space.sm, borderRadius: Radii.control, backgroundColor: Growth.amberSoft },
  heldRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.xs },
  facts: { paddingVertical: 6, paddingLeft: 9 },
  fact: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 31 },
  factLabel: { width: 74, fontSize: 12.5, lineHeight: 18, fontWeight: '500', color: Maple.navy },
  mfa: { alignSelf: 'flex-start' },
  block: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingVertical: 11, paddingHorizontal: 2 },
  blockTitle: { fontSize: 14.5, lineHeight: 21, fontWeight: '700', color: Maple.navy },
  schoolRow: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingVertical: 1 },
  primary: { backgroundColor: Growth.mint },
  billing: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingTop: 1 },
  activeDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: Growth.mintDot },
  section: { paddingVertical: 11, paddingHorizontal: 4 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: Space.md, paddingBottom: 6 },
  link: { fontSize: 13.5, lineHeight: 18, color: Maple.blue, textDecorationLine: 'underline' },
  event: { flexDirection: 'row', gap: Space.xs, minHeight: 25 },
  eventMark: { width: 16, alignItems: 'center' },
  eventDot: { width: 13, height: 13, marginTop: 3, borderRadius: 7, borderWidth: 3, borderColor: Growth.mint, backgroundColor: Growth.mintDot },
  eventLine: { flex: 1, width: 1.5, marginVertical: 1, backgroundColor: Growth.mint },
  eventText: { fontSize: 12.2, lineHeight: 19, color: Maple.navy },
  eventAt: { fontSize: 11.8, lineHeight: 19, color: Maple.secondary },
  requests: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 39, paddingHorizontal: Space.md, borderRadius: Radii.control, backgroundColor: Growth.mint },
  requestsOpen: { backgroundColor: Growth.amberSoft },
  last: { gap: Space.sm, paddingTop: Space.md, paddingBottom: 0, paddingHorizontal: 0, marginTop: Space.xs },
  manage: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Space.sm, height: 39, borderRadius: Radii.control, backgroundColor: Maple.blue },
  manageHover: { backgroundColor: Maple.blueHover },
  manageText: { fontSize: 14.5, lineHeight: 20, fontWeight: '600', color: Maple.white },
  reason: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.sm, padding: Space.sm, borderRadius: Radii.control, backgroundColor: Growth.amberSoft },
  reasonText: { fontSize: 12.5, lineHeight: 18, color: Maple.navy },
  phoneCard: { padding: Space.md, borderRadius: Radii.card },
  phoneHead: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingBottom: Space.sm },
  phoneName: { fontSize: 18, lineHeight: 25, fontWeight: '700', color: Maple.navy, letterSpacing: -0.2 },
  phoneFact: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingVertical: Space.sm },
  phoneTitle: { fontSize: 14.5, lineHeight: 20, fontWeight: '600', color: Maple.navy },
  phoneActions: { flexDirection: 'row', justifyContent: 'space-between', paddingBottom: Space.sm },
  outline: { minHeight: 34, justifyContent: 'center', paddingHorizontal: 10, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  outlineText: { fontSize: 13, lineHeight: 18, fontWeight: '600', color: Maple.navy },
  phoneManage: { minHeight: 34, justifyContent: 'center', paddingHorizontal: 10, borderRadius: Radii.control, backgroundColor: Maple.blue },
  phoneManageText: { fontSize: 13, lineHeight: 18, fontWeight: '600', color: Maple.white },
});
