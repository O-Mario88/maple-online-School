/**
 * System Operations' incident dialog in a live build, in the invoice dialogs' look: the incident, the step it is on,
 * moving it on, and its timeline of who moved it when (the design's row menu offers the timeline).
 */
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Btn } from '@/features/portal/PortalParts';

import { Frame, modalStyles as styles } from './InvoiceModals';

export interface OpsIncidentView {
  id: string;
  title: string;
  service: string;
  time: string;
  status: string;
  /** Who moved it on and when, newest first. */
  trail: readonly string[];
}

interface Props {
  incident: OpsIncidentView | null;
  onAdvance: (id: string) => Promise<string | undefined>;
  onClose: () => void;
}

export function IncidentModal({ incident, ...rest }: Props) {
  if (!incident) return null;
  return <IncidentDialog key={`${incident.id}-${incident.status}`} incident={incident} {...rest} />;
}

function IncidentDialog({ incident: i, onAdvance, onClose }: Props & { incident: OpsIncidentView }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const resolved = i.status === 'Resolved';
  const advance = async () => {
    if (busy) return;
    setBusy(true);
    const err = await onAdvance(i.id);
    setBusy(false);
    setError(err ?? '');
  };
  return (
    <Frame visible title={`${i.id}: ${i.title}`} onClose={onClose}>
      <Text style={styles.body}>{`${i.service} • began ${i.time} • ${i.status}`}</Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <View style={styles.btns}>
        <Btn label="Close" kind="outline" onPress={onClose} height={44} style={styles.flex} />
        {resolved ? null : (
          <Pressable style={styles.confirm} onPress={() => void advance()} accessibilityRole="button" accessibilityLabel="Move to next step">
            <Text style={styles.confirmText}>Move to next step</Text>
          </Pressable>
        )}
      </View>
      <Text style={styles.label}>Timeline</Text>
      {i.trail.length ? (
        i.trail.map((line, n) => (
          <Text key={n} style={styles.body}>
            {line}
          </Text>
        ))
      ) : (
        <Text style={styles.body}>No one has moved this incident on yet.</Text>
      )}
    </Frame>
  );
}
