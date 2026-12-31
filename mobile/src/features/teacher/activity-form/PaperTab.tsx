/** The Details tab of a past paper: whom it is for, which paper, how they take it, and when it is open. */
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, Tap } from '@/components/ui';
import { ControlHeight, Maple, Radii, Space } from '@/constants/maple';
import { ui } from '@/features/learner/activity/page-style';
import { TextBox } from '@/features/learner/activity/parts';
import { SelectBox } from '@/features/teacher/marking/marking-parts';
import { placeOf } from '@/features/teacher/papers/paper-upload';
import { UploadPaper } from '@/features/teacher/papers/UploadPaper';
import { MomentBox } from '@/features/teacher/squads/MomentBox';
import { schoolDay } from '@/lib/format/dates';

import { classOf } from './form-live';
import { FormCard, Half, Pair } from './form-parts';
import { openProblem, openWords, paperChoices, paperOf, type PaperPart, waysToTake } from './paper-page';
import type { FormState } from './useActivityForm';

/** A paper of the teacher's own, which learners read on their Past Papers page. */
function OwnPaper({ classes, chosen }: { classes: NonNullable<PaperPart['classes']>; chosen: FormState['draft'] }) {
  const [open, setOpen] = useState(false);
  const here = classOf(classes, chosen);
  const place = here ? placeOf(here, classes) : undefined;
  return (
    <View style={[ui.card, styles.paper]}>
      <Text style={ui.title} accessibilityRole="header">
        A paper of your own
      </Text>
      <Text style={ui.text}>Upload a past question paper and it goes on your learners’ Past Papers page to read. Questions you type yourself are an exercise.</Text>
      <View style={styles.buttons}>
        <Button label="Upload a past paper" icon="upload" variant="secondary" compact onPress={() => setOpen(true)} />
        <Button label="Type an exercise" icon="edit" variant="tertiary" compact onPress={() => router.push('/teach/assignments/new?type=exercise')} />
      </View>
      {open ? <UploadPaper classes={classes} place={place} onClose={() => setOpen(false)} /> : null}
    </View>
  );
}

/** One box for both times; it opens a box for each under itself. */
function OpenBox({ part }: { part: PaperPart }) {
  const [shown, setShown] = useState(false);
  const { choice, change } = part;
  const words = openWords(choice.opens, choice.closes);
  const today = schoolDay(new Date());
  const wrong = openProblem(part, new Date());
  return (
    <View style={ui.stackTight}>
      <Text style={ui.label}>Open from and until</Text>
      <Tap onPress={() => setShown((o) => !o)} label={`Open from and until: ${words}`} expanded={shown} style={styles.box}>
        <Icon name="calendar" size={18} color={Maple.navy} />
        <Text style={[ui.text, styles.words]}>{words}</Text>
      </Tap>
      {shown ? (
        <>
          <MomentBox label="Opens" value={choice.opens} min={today} onChange={(opens) => change({ opens })} />
          <MomentBox label="Closes" value={choice.closes} min={choice.opens.day > today ? choice.opens.day : today} onChange={(closes) => change({ closes })} />
        </>
      ) : null}
      {wrong ? <Text style={[ui.text, styles.wrong]}>{wrong}</Text> : null}
    </View>
  );
}

function noPaper(part: PaperPart, classChosen: boolean): string {
  if (!classChosen) return 'Choose the class and subject to see its papers.';
  if (!part.read) return 'Loading the papers of this subject…';
  return part.papers.length === 0 ? 'Maple has no paper with questions in this subject yet.' : '';
}

export function PaperTab({ s, part }: { s: FormState; part: PaperPart }) {
  const { draft, change, source } = s;
  const { lists } = source;
  const chosenClass = lists.classes.find((c) => c.key === draft.classId);
  const none = noPaper(part, Boolean(draft.classId && draft.subject));
  return (
    <>
      <FormCard title="Activity details" icon="clipboard">
        <TextBox label="Activity title" value={draft.title} maxLength={160} onChangeText={(title) => change({ title })} />
        <SelectBox showLabel label="Activity type" value={draft.type} options={lists.types} onChange={(type) => change({ type })} />
        <Pair>
          <Half>
            <SelectBox showLabel label="Class" value={draft.classId} options={lists.classes} onChange={(classId) => change({ classId })} />
          </Half>
          <Half>
            <SelectBox showLabel label="Subject" value={draft.subject} options={lists.subjects} onChange={(subject) => change({ subject })} />
          </Half>
        </Pair>
        {chosenClass ? <Text style={ui.quiet}>{chosenClass.programme}</Text> : null}
      </FormCard>
      <View style={[ui.card, styles.paper]}>
        <Text style={ui.title} accessibilityRole="header">
          The paper
        </Text>
        <SelectBox showLabel label="Past paper" icon="doc" value={part.choice.paper} options={paperChoices(part.papers)} onChange={(paper) => part.change({ paper })} />
        {none ? <Text style={ui.text}>{none}</Text> : null}
        <Pair>
          <Half>
            <SelectBox showLabel label="How they take it" value={part.choice.timed ? 'timed' : 'untimed'} options={waysToTake(paperOf(part))} onChange={(way) => part.change({ timed: way === 'timed' })} />
          </Half>
          <Half>
            <OpenBox part={part} />
          </Half>
        </Pair>
        <Text style={ui.quiet}>Answers and the marking guide open after the paper closes. Written answers come to you to mark.</Text>
      </View>
      {part.classes ? <OwnPaper classes={part.classes} chosen={draft} /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  paper: { gap: Space.md, borderColor: Maple.navy },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm },
  box: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, minHeight: ControlHeight.touch, paddingHorizontal: Space.sm, paddingVertical: Space.xs, borderRadius: Radii.controlLarge, borderWidth: 1, borderColor: Maple.borderStrong, backgroundColor: Maple.surface },
  words: { flex: 1, color: Maple.navy },
  wrong: { color: Maple.errorText },
});
