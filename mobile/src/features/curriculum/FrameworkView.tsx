import { StyleSheet, Text, View } from 'react-native';

import { Badge, Body, Card, Grid, Section } from '@/components/ui';
import { Radius, Spacing, type Theme, Type } from '@/constants/theme';
import { useStyles } from '@/hooks/use-styles';
import { type FrameworkSection, frameworkSections, type LevelCurriculum, type Periods } from '@/lib/curriculum/programme';
import type { IconName } from '@/lib/icons';

type Source = LevelCurriculum['source'];

const SECTION_ICONS: Record<FrameworkSection['kind'], IconName> = {
  key_learning_outcome: 'target',
  generic_skill: 'bulb',
  value: 'heart',
  cross_cutting_issue: 'layers',
};

const SECTION_SUBTITLES: Record<FrameworkSection['kind'], string> = {
  key_learning_outcome: 'What every learner should achieve by the end of the level',
  generic_skill: 'Developed in every subject, with what to look for',
  value: 'Shape teaching and school life; never assessed or scored',
  cross_cutting_issue: 'Woven through the subjects rather than taught alone',
};

/** "Lower Secondary Curriculum: Curriculum Framework · NCDC 2019 · ISBN …" */
function sourceLine(source: NonNullable<Source>): string {
  const { title, authority, year, isbn } = source;
  return [title, [authority, year].filter(Boolean).join(' '), isbn ? `ISBN ${isbn}` : ''].filter(Boolean).join(' · ');
}

/**
 * A level's competency-based curriculum (docs/curriculum-cbc.md §6): its name and authorities, Maple's adaptation
 * labelled as Maple's and never as official (docs/curriculum-primary.md), then the framework's
 * Key Learning Outcomes, generic skills, values and cross-cutting issues, each with the framework's pages.
 */
export function FrameworkView({ curriculum }: { curriculum: LevelCurriculum }) {
  const { styles } = useStyles(makeStyles);
  const adapted = curriculum.basis === 'maple_adaptation';
  return (
    <Section title={curriculum.name} description={`${curriculum.version_label} · the framework every subject in this level follows`}>
      <Card>
        <View style={styles.badges}>
          {adapted ? <Badge label="Maple CBC Adaptation" tone="accent" /> : <Badge label={curriculum.status === 'active' ? 'Current curriculum' : 'Approved'} tone="good" />}
          <Badge label={`Curriculum: ${curriculum.curriculum_authority}`} tone="accent" />
          <Badge label={`Examinations: ${curriculum.exam_authority}`} tone="info" />
          <Badge label={curriculum.qualification} />
        </View>
        {adapted ? (
          <Body>
            Maple&apos;s own adaptation, written to the Lower Secondary competency-based standard: each topic has a competency, learning outcomes, activities, an assessment strategy and an Activity of
            Integration, and each subject has Project Work, all traced to the pages of the source documents. It is not an official curriculum document.
          </Body>
        ) : null}
        {curriculum.source ? <Body muted>{`${adapted ? 'Main source' : 'Source'}: ${sourceLine(curriculum.source)}`}</Body> : null}
      </Card>
      <Grid min={340}>
        {frameworkSections(curriculum).map((s) => (
          <FrameworkCard key={s.kind} section={s} />
        ))}
      </Grid>
    </Section>
  );
}

function FrameworkCard({ section }: { section: FrameworkSection }) {
  const { styles } = useStyles(makeStyles);
  const subtitle = [SECTION_SUBTITLES[section.kind], section.pages].filter(Boolean).join(' · ');
  if (section.kind === 'value') {
    return (
      <Card title={section.title} subtitle={subtitle} icon={SECTION_ICONS[section.kind]}>
        <View style={styles.badges}>
          {section.items.map((v) => (
            <Badge key={v.code} label={v.name} />
          ))}
        </View>
      </Card>
    );
  }
  return (
    <Card title={section.title} subtitle={subtitle} icon={SECTION_ICONS[section.kind]}>
      {section.items.map((item) => (
        <View key={item.code} style={styles.item}>
          <Text style={styles.itemName}>{item.name}</Text>
          {item.summary ? <Body muted>{item.summary}</Body> : null}
          {item.indicators.length > 0 ? (
            <View style={styles.indicators} accessibilityLabel={`${item.name}: what to look for`}>
              {item.indicators.map((i) => (
                <Text key={i} style={styles.indicator}>
                  {`·  ${i}`}
                </Text>
              ))}
            </View>
          ) : null}
        </View>
      ))}
    </Card>
  );
}

/** "NCDC framework, pp. 11–12" for a rule that names its pages. */
export function ruleSource(pages: string, source: Source | undefined): string {
  if (!pages) return '';
  return source ? `${source.authority} framework, ${pages}` : `Framework, ${pages}`;
}

/** A class's recommended periods a week, from the framework; schools set their own timetables. */
export function PeriodsCard({ periods, source }: { periods: Periods; source: Source | undefined }) {
  const { styles } = useStyles(makeStyles);
  const subtitle = [`${periods.total} periods of ${periods.minutes} minutes a week`, ruleSource(periods.pages, source)].filter(Boolean).join(' · ');
  return (
    <Card title="Time allocation" subtitle={subtitle} icon="clock">
      {periods.rows.map((r) => (
        <View key={r.name} style={styles.period} accessible accessibilityLabel={`${r.name}: ${r.periods} periods`}>
          <Text style={styles.periodName}>{r.name}</Text>
          <Text style={styles.periodCount}>{r.periods}</Text>
        </View>
      ))}
      {periods.note ? <Body muted>{periods.note}</Body> : null}
    </Card>
  );
}

function makeStyles(t: Theme) {
  return StyleSheet.create({
    badges: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
    item: {
      gap: Spacing.one,
      paddingVertical: Spacing.two,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: t.border,
    },
    itemName: { ...Type.bodyStrong, color: t.text },
    indicators: {
      marginTop: Spacing.one,
      padding: Spacing.two,
      gap: Spacing.half,
      borderRadius: Radius.sm,
      backgroundColor: t.backgroundSelected,
    },
    indicator: { ...Type.small, color: t.textSecondary },
    period: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 36,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: t.border,
    },
    periodName: { ...Type.body, color: t.text, flex: 1 },
    periodCount: { ...Type.bodyStrong, color: t.text, fontVariant: ['tabular-nums'] },
  });
}
