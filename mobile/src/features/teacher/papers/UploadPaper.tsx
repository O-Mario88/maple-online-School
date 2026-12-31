/**
 * Uploading a past paper for a class: whom it is for, which paper it is and its file, with the papers already added,
 * each of which the teacher can take off the Past Papers page again.
 */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui';
import { Space } from '@/constants/maple';
import { pickFiles } from '@/features/learner/exams/apply/documentFiles';
import { ui } from '@/features/learner/activity/page-style';
import { Drawer, Part, Problem } from '@/features/teacher/marking/marking-parts';
import type { LocalFile } from '@/lib/network/feedback-media';
import { toast } from '@/lib/toast';

import { addedTitle, emptyPaperUpload, onlyPlace, PAPER_FILES, type PaperClass, type PaperUpload, uploadProblem, uploadTitle } from './paper-upload';
import { PaperFields } from './PaperFields';
import { usePaperUploads, useUploadedPapers } from './papers-api';

interface Props {
  readonly classes: readonly PaperClass[];
  /** The place it starts on, as paperPlaces keys it. */
  readonly place?: string;
  readonly onClose: () => void;
}

const why = (e: unknown): string => (e instanceof Error ? e.message : 'Something went wrong. Please try again.');

export function UploadPaper({ classes, place, onClose }: Props) {
  const [paper, setPaper] = useState<PaperUpload>(() => emptyPaperUpload(place ?? onlyPlace(classes)));
  const [file, setFile] = useState<LocalFile | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const { add } = usePaperUploads();

  const choose = async () => {
    try {
      const [picked] = await pickFiles(false, PAPER_FILES);
      if (picked) setFile(picked);
      setProblem(null);
    } catch (e) {
      setProblem(why(e));
    }
  };
  const upload = async () => {
    const missing = uploadProblem(paper, new Date()) ?? (file ? null : 'Choose the paper’s file.');
    setProblem(missing);
    if (missing || !file) return;
    try {
      await add.mutateAsync({ title: uploadTitle(paper, classes), paper, file });
      toast('Uploaded. It is on your learners’ Past Papers page.');
      onClose();
    } catch (e) {
      setProblem(why(e));
    }
  };

  return (
    <Drawer visible title="Upload a past paper" subtitle="Learners open and read it on their Past Papers page." onClose={onClose} footer={<Button label="Upload paper" icon="upload" compact onPress={upload} busyLabel="Uploading…" />}>
      <PaperFields value={paper} classes={classes} onChange={(next) => { setPaper(next); setProblem(null); }} />
      <View style={styles.file}>
        <Text style={[ui.text, ui.grow]}>{file ? file.name : 'A PDF, a Word file or a picture'}</Text>
        <Button label={file ? 'Change file' : 'Choose file'} icon="doc" variant="secondary" compact onPress={choose} />
      </View>
      <Problem says={problem} />
      <AddedPapers />
    </Drawer>
  );
}

/** The papers the teacher has on the Past Papers page. */
function AddedPapers() {
  const added = useUploadedPapers();
  const { takeOff } = usePaperUploads();
  if (!added.data || added.data.length === 0) return added.error ? <Problem says={added.error.message} /> : null;
  return (
    <Part title="Papers you have added" note="Taking one off keeps its file in your library.">
      {added.data.map((p) => (
        <View key={p.id} style={styles.file}>
          <View style={ui.grow}>
            <Text style={ui.text}>{addedTitle(p)}</Text>
            <Text style={ui.quiet}>{p.level}</Text>
          </View>
          <Button label="Take off" accessibilityLabel={`Take off ${addedTitle(p)}`} variant="tertiary" compact onPress={async () => { await takeOff.mutateAsync(p.id).catch((e: unknown) => toast(why(e))); }} />
        </View>
      ))}
    </Part>
  );
}

const styles = StyleSheet.create({ file: { flexDirection: 'row', alignItems: 'center', gap: Space.sm } });
