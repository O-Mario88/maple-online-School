/** Uploading a file to the Resource Library: what it is called, what kind it is, whom a past paper is for, and its cover. */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, ErrorText, Type } from '@/components/ui';
import { Sheet } from '@/components/ui/Sheet';
import { Space } from '@/constants/maple';
import { ThumbnailUploadField } from '@/features/learner/library/ThumbnailUploadField';
import { Choice, Choices, Input } from '@/features/shared/DesignForm';
import { emptyPaperUpload, type PaperUpload, uploadProblem } from '@/features/teacher/papers/paper-upload';
import { PaperFields } from '@/features/teacher/papers/PaperFields';
import { type ChosenThumbnail, validateThumbnail } from '@/lib/library/thumbnail';
import { toast } from '@/lib/toast';

import type { LibraryUploadType, TeacherLibraryLive } from './library-actions';

const TYPES: readonly { value: LibraryUploadType; label: string }[] = [
  { value: 'textbook', label: 'Book / Textbook' },
  { value: 'notes', label: 'Class Notes' },
  { value: 'video', label: 'Video Lesson' },
  { value: 'worksheet', label: 'Worksheet' },
  { value: 'mock_exam', label: 'Past Paper' },
];

/** What the card shows when no thumbnail is chosen. */
const COVER_NOTE = {
  file: 'You can leave the thumbnail out. A PDF then shows its own first page, and a Word, PowerPoint or Excel file gets a cover with its title.',
  video: 'You can leave the thumbnail out. The video then shows a still from its first second.',
} as const;

export function UploadBox({ visible, live, onClose }: { visible: boolean; live?: TeacherLibraryLive; onClose: () => void }) {
  const [title, setTitle] = useState('');
  const [type, setType] = useState<LibraryUploadType>('textbook');
  const [thumbnail, setThumbnail] = useState<ChosenThumbnail | null>(null);
  const [paper, setPaper] = useState<PaperUpload>(emptyPaperUpload);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const classes = type === 'mock_exam' ? (live?.paperClasses ?? []) : [];

  const wrong = (): string | null => {
    if (!title.trim()) return 'Enter a title for this resource.';
    const cover = thumbnail ? validateThumbnail(type, thumbnail) : null;
    return cover ?? (classes.length > 0 ? uploadProblem(paper, new Date()) : null);
  };
  const done = () => {
    setTitle('');
    setThumbnail(null);
    setPaper(emptyPaperUpload());
    onClose();
  };
  const submit = async () => {
    const before = wrong();
    setProblem(before);
    if (before) return;
    if (!live) {
      toast(`Uploaded "${title.trim()}" to the library.`);
      done();
      return;
    }
    setBusy(true);
    const after = await live.upload({ title: title.trim(), type, thumbnail, ...(classes.length > 0 ? { paper } : {}) });
    setBusy(false);
    setProblem(after);
    if (!after) done();
  };

  return (
    <Sheet visible={visible} title="Upload Content & Thumbnail" onClose={onClose}>
      <View style={st.form}>
        <Input label="Title" value={title} onChangeText={setTitle} placeholder="e.g. Senior 3 Mathematics Textbook" />
        <Type role="label">Content Type</Type>
        <Choices>
          {TYPES.map((t) => (
            <Choice key={t.value} label={t.label} on={type === t.value} onPress={() => setType(t.value)} />
          ))}
        </Choices>
        {classes.length > 0 ? <PaperFields value={paper} classes={classes} keeps onChange={setPaper} /> : null}
        <ThumbnailUploadField contentType={type} value={thumbnail} onChange={setThumbnail} />
        <Type role="meta">{COVER_NOTE[type === 'video' ? 'video' : 'file']}</Type>
        {problem ? <ErrorText message={problem} /> : null}
        <Button label="Upload Resource" icon="upload" onPress={() => void submit()} busy={busy} busyLabel="Uploading…" />
      </View>
    </Sheet>
  );
}

const st = StyleSheet.create({ form: { gap: Space.sm } });
