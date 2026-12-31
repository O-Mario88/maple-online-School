import { useMemo, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { Icon } from '@/components/icon';
import { Banner, Button, ErrorText, Loading, Type } from '@/components/ui';
import { Sheet } from '@/components/ui/Sheet';
import { Maple, Radii, Space } from '@/constants/maple';
import { api } from '@/lib/api/client';
import { dayMonthYear } from '@/lib/format/dates';
import { mockData } from '@/lib/mock';
import { qrPath } from '@/lib/qr';
import { copyText, saveText, shareText, webOrigin } from '@/lib/save-text';

import type { PassportData } from './PassportBody';

const QR_SIDE = 190;
const TITLE = 'Share your Learning Passport';

export interface PassportLink {
  link: string;
  until: string;
}

/** Makes a private link to the passport; the design build's opens nothing. */
async function makeLink(): Promise<PassportLink> {
  if (mockData()) return { link: 'https://maple.school/passport/sample', until: '2026-12-01T00:00:00Z' };
  const { data, error } = await api.POST('/api/v1/learner/passport/share/', {});
  if (!data) throw new Error((error as { detail?: string } | undefined)?.detail ?? 'The link could not be made. Please try again.');
  return { link: `${webOrigin() || 'https://maple.school'}${data.path}`, until: data.expires_at };
}

/** The passport's QR code and link, to show or send. */
export function ShareBox({ shared, onClose }: { shared: PassportLink; onClose: () => void }) {
  const qr = useMemo(() => qrPath(shared.link), [shared.link]);
  const [said, setSaid] = useState<{ tone: 'good' | 'danger'; text: string } | null>(null);
  const web = Platform.OS === 'web';
  const send = async () => {
    if (!web) return shareText(`My Maple Learning Passport ${shared.link}`);
    const copied = await copyText(shared.link);
    setSaid(copied ? { tone: 'good', text: 'Link copied.' } : { tone: 'danger', text: 'This browser can’t copy. Select the link above and copy it yourself.' });
  };
  return (
    <>
      <View style={styles.code}>
        <View role="img" accessibilityLabel="QR code that opens your Learning Passport">
          <Svg width={QR_SIDE} height={QR_SIDE} viewBox={`0 0 ${qr.size} ${qr.size}`}>
            <Path d={qr.d} fill={Maple.navy} />
          </Svg>
        </View>
        <Type role="bodySecondary">{`Anyone who scans this sees what you chose to share. The link works until ${dayMonthYear(shared.until)}.`}</Type>
      </View>
      <View style={styles.field}>
        <Type role="label">Link</Type>
        <View style={styles.link}>
          <Icon name="link" size={18} color={Maple.navy} />
          <Text style={styles.linkText} selectable>
            {shared.link}
          </Text>
        </View>
      </View>
      {said ? <Banner tone={said.tone} title={said.text} /> : null}
      <Button label={web ? 'Copy link' : 'Send link'} block onPress={send} />
      <Button label="Close" variant="secondary" block onPress={onClose} />
    </>
  );
}

/** The passport's two buttons: Share with QR, and a copy to keep. */
export function PassportActions({ p }: { p: PassportData }) {
  const [open, setOpen] = useState(false);
  const [shared, setShared] = useState<PassportLink | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const share = async () => {
    setOpen(true);
    if (shared) return;
    setProblem(null);
    try {
      setShared(await makeLink());
    } catch (e) {
      setProblem((e as Error).message);
    }
  };
  return (
    <>
      <Button label="Share with QR" icon="qr" compact onPress={() => void share()} />
      <Button label="Download PDF" icon="download" variant="secondary" compact onPress={() => saveText(`learning-passport-${p.id}.txt`, `Maple Learning Passport\n${p.learner}\n${p.id}`)} />
      <Sheet visible={open} title={TITLE} onClose={() => setOpen(false)}>
        {shared ? <ShareBox shared={shared} onClose={() => setOpen(false)} /> : null}
        {!shared && !problem ? <Loading label="Making your link" /> : null}
        {problem ? (
          <>
            <ErrorText message={problem} />
            <Button label="Try again" onPress={share} />
          </>
        ) : null}
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  code: { alignItems: 'center', gap: Space.xs },
  field: { gap: Space.xs },
  link: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 44, borderWidth: 1, borderColor: Maple.borderStrong, borderRadius: Radii.control, paddingHorizontal: Space.md, paddingVertical: Space.sm },
  linkText: { flex: 1, fontSize: 15, lineHeight: 21, color: Maple.navy },
});
