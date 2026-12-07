/**
 * The Curriculum Coverage Centre, at the head of Curriculum review's Coverage view: every class Maple teaches, from
 * Primary 4 to Senior 6, added up from the same matrices the view opens, so the figures here and a class's matrix
 * never disagree. Outcomes are counted, never resources, and only reviewed Maple-wide resources count.
 */
import { StyleSheet, View } from 'react-native';

import { Badge, Banner, Card, Grid, Loading, ProgressBar, Row, Stat, Tap, Type } from '@/components/ui';
import { Radius, Spacing, type Theme } from '@/constants/theme';
import { useStyles } from '@/hooks/use-styles';
import { classCoverageLine, coveredShare, developmentPriorities, priorityLine, type ClassCoverageTotal } from '@/lib/curriculum/coverage';

import { useCoverageCentre } from './coverage-api';

interface CoverageCentreProps {
  /** Opens a class's subjects below. */
  onClass: (c: ClassCoverageTotal) => void;
  /** Opens the content development queue. */
  onDevelop: () => void;
}

const percent = (share: number | null) => (share === null ? 'Not yet' : `${Math.round(share * 100)}%`);

export function CoverageCentre({ onClass, onDevelop }: CoverageCentreProps) {
  const centre = useCoverageCentre();
  if (centre.isError) return <Banner tone="danger" title="Could not load the Coverage Centre" body={centre.error.message} />;
  if (!centre.data) return <Loading label="Adding up every class" />;
  const data = centre.data;
  const priorities = developmentPriorities(data.gaps);
  return (
    <Card title="Curriculum Coverage Centre" subtitle="Uganda · Primary 4 to Senior 6" icon="target">
      <Grid min={130}>
        <Stat label="Classes" value={String(data.classes.length)} icon="school" tone="info" />
        <Stat label="Topics" value={String(data.topics)} icon="list" tone="accent" />
        <Stat label="Outcomes" value={String(data.outcomes)} icon="flag" tone="warning" />
        <Stat label="Coverage" value={percent(coveredShare(data))} icon="chart" tone="good" detail={`${data.outcomes_covered} outcomes covered`} />
      </Grid>
      <Type role="label">Coverage by academic class</Type>
      <View>
        {data.classes.map((c) => (
          <ClassBar key={c.id} total={c} onPress={() => onClass(c)} />
        ))}
      </View>
      <Type role="label">Academic content development priorities</Type>
      <View>
        {priorities.map((p) => (
          <Row
            key={p.key}
            icon={p.icon}
            title={p.label}
            detail={priorityLine(p)}
            badge={<Badge label={p.missing === 0 ? 'No gaps' : `${p.missing} gaps`} tone={p.missing === 0 ? 'good' : 'danger'} />}
            onPress={onDevelop}
            accessibilityHint="Opens the content development queue"
          />
        ))}
      </View>
      <Type role="meta">
        Coverage is worked out from the approved curriculum and the reviewed resources that cover each learning outcome. A gap is a topic with no
        resource of the kind yet, published or waiting.
      </Type>
    </Card>
  );
}

function ClassBar({ total, onPress }: { total: ClassCoverageTotal; onPress: () => void }) {
  const { styles } = useStyles(makeStyles);
  const share = coveredShare(total);
  return (
    <Tap onPress={onPress} label={`${total.name}: ${classCoverageLine(total)}`} hint="Shows its subjects" disabled={!total.has_curriculum} style={styles.bar} hoverStyle={styles.barHover}>
      {share === null ? (
        <Type role="body">{total.name}</Type>
      ) : (
        <ProgressBar label={total.name} value={share} tone={share >= 0.75 ? 'good' : share >= 0.4 ? 'accent' : 'warning'} />
      )}
      <Type role="meta">{classCoverageLine(total)}</Type>
    </Tap>
  );
}

function makeStyles(t: Theme) {
  return StyleSheet.create({
    bar: { gap: Spacing.one, paddingVertical: Spacing.two, paddingHorizontal: Spacing.two, borderRadius: Radius.md },
    barHover: { backgroundColor: t.backgroundElement },
  });
}
