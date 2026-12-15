/**
 * Live Platform Admin Home (`/`) cards backed by Maple Command Go APIs:
 * `overview`, `trust`, `institutions`, and `ops`.
 */
import { router } from 'expo-router';
import { useMemo } from 'react';

import { Badge, Card, Grid, Loading, Row, Stat } from '@/components/ui';
import { useInstitutionsPage } from '@/features/command/institutions/institutions-api';
import { useOpsPage } from '@/features/command/ops/ops-api';
import { useMapleOverview } from '@/features/command/overview/overview-api';
import { useTrustHubPage } from '@/features/command/trust-hub/trust-hub-api';

import { commandHomeFromApi } from './command-home-data';

export function LiveCommandHome() {
  const overview = useMapleOverview();
  const trust = useTrustHubPage();
  const institutions = useInstitutionsPage();
  const ops = useOpsPage('24h');

  const view = useMemo(
    () =>
      commandHomeFromApi({
        overview: overview.data,
        trust: trust.data,
        institutions: institutions.data,
        ops: ops.data,
      }),
    [overview.data, trust.data, institutions.data, ops.data],
  );

  const loading = overview.isPending && trust.isPending && institutions.isPending && ops.isPending;

  if (loading) {
    return <Loading label="Loading Maple Command overview" />;
  }

  return (
    <>
      {view.northStar.length > 0 ? (
        <Grid min={180}>
          {view.northStar.map((n) => (
            <Stat key={n.label} label={n.label} value={n.value} detail={n.delta} icon="chart" tone="accent" />
          ))}
        </Grid>
      ) : null}
      <Grid min={380}>
        {view.trustQueue.length > 0 ? (
          <Card title="Trust & safety queue" icon="flag">
            {view.trustQueue.map((t) => (
              <Row
                key={t.id}
                title={`${t.kind} · ${t.subject}`}
                detail={t.ai}
                badge={<Badge label={t.priority} tone={t.priority === 'urgent' || t.priority === 'high' ? 'warning' : 'neutral'} />}
                onPress={() => router.navigate('/command/trust')}
              />
            ))}
          </Card>
        ) : null}
        {view.pipeline.length > 0 ? (
          <Card title="School adoption pipeline" icon="school">
            {view.pipeline.map((p) => (
              <Row
                key={p.school}
                title={p.school}
                detail={`${p.teachersActive} active teachers · ${p.learners} learners`}
                badge={<Badge label={p.stage} tone={p.stage === 'Contract' || p.stage === 'Active Tenant' ? 'good' : 'accent'} />}
                onPress={() => router.navigate('/command/institutions')}
              />
            ))}
          </Card>
        ) : null}
        {view.ops.length > 0 ? (
          <Card title="Platform operations health" icon="live">
            {view.ops.map((o) => (
              <Row
                key={o.label}
                title={o.label}
                detail={o.value}
                badge={<Badge label={o.ok ? 'Healthy' : 'Attention'} tone={o.ok ? 'good' : 'warning'} />}
                onPress={() => router.navigate('/command/ops')}
              />
            ))}
          </Card>
        ) : null}
      </Grid>
    </>
  );
}
