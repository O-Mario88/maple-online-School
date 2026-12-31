import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Badge, Card, EmptyState, Grid, Row, Table } from '@/components/ui';
import { Radius, Spacing, type Theme, Type } from '@/constants/theme';
import { useStyles } from '@/hooks/use-styles';
import type { components } from '@/lib/api/schema';
import type { MockData } from '@/mock';

export type PassportData = MockData['learner']['passport'];

export const passportFrom = (api: components['schemas']['AccountLearnerPassportResponse']): PassportData => ({
  learner: api.learner,
  id: api.id,
  records: api.records,
  certificates: api.certificates,
  selfStudy: api.self_study,
});

/** A Learning Passport: whose it is, their verified records apart from self-study. actions sit under its heading. */
export function PassportBody({ p, actions }: { p: PassportData; actions?: ReactNode }) {
  const { theme, styles } = useStyles(makeStyles);
  return (
    <>
      <View style={styles.pass}>
        <View style={styles.flex}>
          <Text style={styles.over}>Maple Learning Passport</Text>
          <Text style={styles.name}>{p.learner}</Text>
          <Text style={styles.id}>{p.id}</Text>
        </View>
        <View style={styles.qr} role="img" accessibilityLabel="QR code to verify this passport">
          <Icon name="qr" size={64} color={theme.sidebar} />
        </View>
      </View>
      {actions ? <View style={styles.actions}>{actions}</View> : null}
      <Card title="Verified school records" subtitle="Signed by the school; can't be edited" icon="check">
        {p.records.length === 0 ? (
          <EmptyState icon="check" title="No verified school records yet" body="Published term report cards from your school will appear here automatically." />
        ) : (
          <Table
            rows={p.records}
            rowKey={(r) => r.term}
            columns={[
              { key: 'term', label: 'Term', render: (r) => r.term },
              { key: 'school', label: 'School', flex: 1.5, render: (r) => r.school },
              { key: 'class', label: 'Class', render: (r) => r.class },
              { key: 'avg', label: 'Average', align: 'right', render: (r) => `${r.average}%` },
              { key: 'v', label: 'Status', align: 'right', render: () => <Badge label="Verified" tone="good" /> },
            ]}
          />
        )}
      </Card>
      <Grid min={320}>
        <Card title="Certificates" icon="star">
          {p.certificates.length === 0 ? (
            <EmptyState icon="star" title="No certificates yet" body="Verified Maple certificates appear here as you earn them." />
          ) : (
            p.certificates.map((c) => (
              <Row key={c.credential} icon="star" title={c.title} detail={`${c.issuer} · ${c.date} · ${c.credential}`} />
            ))
          )}
        </Card>
        <Card title="Self-study" subtitle="Not verified by a school" icon="book">
          {p.selfStudy.length === 0 ? (
            <EmptyState icon="book" title="No self-study logged yet" body="Independent courses and revision tracks appear here." />
          ) : (
            p.selfStudy.map((s) => (
              <Row key={s.title} icon="book" title={s.title} detail={`${s.hours} hours`} badge={s.completed ? <Badge label="Completed" tone="good" /> : <Badge label="In progress" />} />
            ))
          )}
        </Card>
      </Grid>
    </>
  );
}

function makeStyles(t: Theme) {
  return StyleSheet.create({
    flex: { flex: 1 },
    pass: { flexDirection: 'row', alignItems: 'center', gap: Spacing.four, padding: Spacing.four, borderRadius: 20, backgroundColor: t.sidebar },
    over: { ...Type.overline, color: t.accent },
    name: { ...Type.title, color: t.sidebarText },
    id: { ...Type.small, color: t.sidebarMuted, fontVariant: ['tabular-nums'] },
    qr: { width: 96, height: 96, borderRadius: Radius.md, backgroundColor: t.sidebarText, alignItems: 'center', justifyContent: 'center' },
    actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  });
}
