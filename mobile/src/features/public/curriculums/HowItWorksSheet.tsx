import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, IconButton } from '@/components/ui';
import { Sheet } from '@/components/ui/Sheet';
import { Maple, Radii, TypeScale } from '@/constants/maple';
import { useReducedMotion } from '@/lib/motion';

import { nextScene, SCENE_MS, SCENES } from './content';

/**
 * "Watch how it works": a short walkthrough that plays itself, one scene every few seconds,
 * following a lesson from the board's syllabus to exam practice. It stops on the last scene;
 * the viewer can pause, step back or step on. With reduced motion it waits for the viewer.
 */
export function HowItWorksSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const still = useReducedMotion();
  const [scene, setScene] = useState(0);
  const [playing, setPlaying] = useState(!still);

  useEffect(() => {
    if (!visible || !playing) return undefined;
    const timer = setTimeout(() => {
      const next = nextScene(scene, SCENES.length);
      if (next === null) setPlaying(false);
      else setScene(next);
    }, SCENE_MS);
    return () => clearTimeout(timer);
  }, [visible, playing, scene]);

  const close = () => {
    setScene(0);
    setPlaying(!still);
    onClose();
  };
  const go = (to: number) => {
    setPlaying(false);
    setScene(to);
  };
  const s = SCENES[scene];
  const last = scene === SCENES.length - 1;

  return (
    <Sheet visible={visible} title="How Maple keeps lessons on your syllabus" onClose={close}>
      <View style={styles.progress} accessibilityRole="progressbar" accessibilityLabel={`Scene ${scene + 1} of ${SCENES.length}`} accessibilityValue={{ min: 1, max: SCENES.length, now: scene + 1 }}>
        {SCENES.map((x, i) => (
          <View key={x.title} style={[styles.dash, i <= scene && styles.dashOn]} />
        ))}
      </View>
      <View style={styles.scene} accessibilityLiveRegion="polite">
        <View style={styles.tile}>
          <Icon name={s.icon} size={26} color={Maple.blue} />
        </View>
        <Text style={styles.step}>{`Step ${scene + 1} of ${SCENES.length}`}</Text>
        <Text style={styles.title} accessibilityRole="header">
          {s.title}
        </Text>
        <Text style={styles.body}>{s.body}</Text>
        <View style={styles.example}>
          <Icon name="check" size={16} color={Maple.successText} />
          <Text style={styles.exampleText}>{s.example}</Text>
        </View>
      </View>
      <View style={styles.controls}>
        <IconButton variant="outline" icon="chevronLeft" label="Previous step" onPress={() => go(scene - 1)} disabled={scene === 0} />
        <Button icon={playing ? 'pause' : 'play'} label={playing ? 'Pause' : last ? 'Watch again' : 'Play'} onPress={() => (last && !playing ? go(0) : setPlaying((p) => !p))} />
        <IconButton variant="outline" icon="chevronRight" label="Next step" onPress={() => go(scene + 1)} disabled={last} />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  progress: { flexDirection: 'row', gap: 6 },
  dash: { flex: 1, height: 4, borderRadius: Radii.pill, backgroundColor: Maple.border },
  dashOn: { backgroundColor: Maple.blue },
  scene: { gap: 8, paddingVertical: 8 },
  tile: { width: 52, height: 52, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.card, backgroundColor: Maple.blueSoft },
  step: { ...TypeScale.meta, color: Maple.secondary },
  title: { ...TypeScale.sectionTitle, color: Maple.navy },
  body: { ...TypeScale.body, color: Maple.body },
  example: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: Radii.controlLarge, backgroundColor: Maple.successSoft },
  exampleText: { ...TypeScale.label, flex: 1, color: Maple.navy },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12 },
});
