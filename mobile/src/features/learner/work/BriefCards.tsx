/** What the learner was asked to do, and what there is to help. */
import { type Href, router } from 'expo-router';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import type { IconName } from '@/lib/icons';
import { toast } from '@/lib/toast';

import { MathText } from './MathText';
import { PdfIcon } from './PdfIcon';
import type { Workspace } from './useWorkspace';
import { card } from './work-style';
import { WorkButton } from './WorkButton';
import type { WorkPage, WorkResource } from './workspace';

const DIAGRAM_RATIO = 490 / 234;
const ASSETS = '/api/';

export function InstructionsCard({ work }: { work: WorkPage }) {
  return (
    <View style={card.card}>
      <Text style={card.title} accessibilityRole="header">
        Instructions
      </Text>
      {work.scenario ? (
        <MathText text={work.scenario} style={styles.scenario} {...(work.steps.length > 0 ? { lead: 'Scenario:' } : {})} />
      ) : (
        <Text style={card.quiet}>Your teacher gave no written instructions. Ask in the class chat if you aren’t sure what to do.</Text>
      )}
      {work.steps.map((step, i) => (
        <View key={step.title} style={styles.step}>
          <View style={styles.number}>
            <Text style={styles.numberText}>{i + 1}</Text>
          </View>
          <View style={card.grow}>
            <Text style={card.name}>{step.title}</Text>
            <MathText text={step.body} style={styles.stepBody} />
          </View>
        </View>
      ))}
      {work.diagram ? <Image source={work.diagram} style={styles.diagram} contentFit="contain" accessibilityLabel={`Diagram for ${work.title}`} /> : null}
      {work.competency ? (
        <View style={card.note}>
          <View style={card.row}>
            <Icon name="layers" size={20} color={Maple.blue} />
            <Text style={card.name}>CBC competency</Text>
          </View>
          <Text style={card.text}>{work.competency}</Text>
          {work.competency_tag ? (
            <View style={styles.tag}>
              <Text style={styles.tagText}>{work.competency_tag}</Text>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const RESOURCE_LOOKS: Readonly<Record<string, IconName>> = { Watch: 'watch', Read: 'book', Open: 'link' };

function ResourceRow({ r, s }: { r: WorkResource; s: Workspace }) {
  const go = () => {
    if (r.href.startsWith(ASSETS)) void s.open({ path: r.href, name: r.file_name || `${r.title.replace(/:$/, '')} – ${r.meta}`.replace(/[()/\\]/g, '') + '.pdf' });
    else if (r.href.startsWith('/')) router.push(r.href as Href);
    else if (r.href) Linking.openURL(r.href).catch(() => toast('Could not open that page.'));
  };
  const words = (
    <Text style={[card.text, card.grow]}>
      <Text style={card.name}>{r.title}</Text>
      {r.title.endsWith(':') ? ` ${r.meta}` : `\n${r.meta}`}
    </Text>
  );
  const plain = r.action !== 'Watch' && r.action !== 'Download';
  const icon = r.action === 'Download' ? <PdfIcon color={Maple.navy} /> : <Icon name={RESOURCE_LOOKS[r.action] ?? 'chatBubble'} size={24} color={Maple.navy} strokeWidth={1.5} />;
  if (!r.href) return null;
  if (plain) {
    return (
      <Pressable style={[card.row, card.line, styles.resource]} onPress={go} accessibilityRole="link" accessibilityLabel={`${r.title}. ${r.meta}`}>
        {icon}
        {words}
        <Icon name="arrowRight" size={20} color={Maple.navy} />
      </Pressable>
    );
  }
  return (
    <View style={[card.row, card.line, styles.resource]}>
      {icon}
      {words}
      <WorkButton label={r.action} icon={r.action === 'Watch' ? 'playFill' : 'download'} look={r.action === 'Watch' ? 'smallMain' : 'small'} onPress={go} says={`${r.action} ${r.title.replace(/:$/, '')}`} />
    </View>
  );
}

export function ResourcesCard({ s }: { s: Workspace }) {
  if (!s.work.resources.some((r) => r.href)) return null;
  return (
    <View style={card.card}>
      <Text style={card.title} accessibilityRole="header">
        Resources
      </Text>
      {s.work.resources.map((r, i) => (
        <ResourceRow key={`${i}-${r.title}`} r={r} s={s} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  scenario: { ...TypeScale.bodySecondary, color: Maple.navy },
  step: { flexDirection: 'row', gap: Space.sm },
  number: { width: 30, height: 30, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.pill, backgroundColor: Maple.blueSelected },
  numberText: { ...TypeScale.cardTitle, color: Maple.navy },
  stepBody: { ...TypeScale.meta, color: Maple.body },
  diagram: { width: '92%', maxWidth: 420, alignSelf: 'center', aspectRatio: DIAGRAM_RATIO },
  tag: { alignSelf: 'flex-end', paddingHorizontal: Space.sm, paddingVertical: 2, borderRadius: Radii.pill, backgroundColor: Maple.successSoft },
  tagText: { ...TypeScale.meta, fontWeight: '500', color: Maple.successText },
  resource: { paddingTop: Space.sm, paddingBottom: Space.xxs },
});
