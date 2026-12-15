/**
 * School admin › Library's sheets in real builds: Upload Resource (a file with its title, kind, level and folder), the
 * phone's filters, and a resource's options (rename, move, share with every teacher, departments, chosen teachers, classes or parents,
 * download, move to the trash). Each sends to the Go API and says what happened in the API's words.
 */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button, Chip, ChipRow, ErrorText } from '@/components/ui';
import { Sheet } from '@/components/ui/Sheet';
import { BODY, NAVY } from '@/features/portal/tokens';
import type { LibraryLive } from '@/features/school/admin/LibraryViews';
import { SelectBox } from '@/features/school/kit/AdminKit';
import { Input } from '@/features/shared/DesignForm';
import { type PickedFile, pickUpload } from '@/lib/pick-file';
import { toast } from '@/lib/toast';

import type { Audience, LibraryActions } from './library-api';
import { type ApiKind, type ApiResource, KIND_LABEL, LEVEL_LABEL, type Named } from './library-data';

const ACCEPT = '.pdf,.docx,.pptx,.xlsx,.png,.jpg,.jpeg,.mp4';
const NO_FOLDER = 'No folder';
const ANY_LEVEL = 'Any level';
const KINDS = Object.entries(KIND_LABEL) as [ApiKind, string][];
const LEVELS = Object.entries(LEVEL_LABEL);

const titleOf = (name: string) => name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();

/** The phone's filter button: the desk's filters (type, subject, grade, department, order) in a sheet. */
export function FiltersSheet({ visible, filters, onClose }: { visible: boolean; filters: LibraryLive['filters']; onClose: () => void }) {
  const rows = [
    ['Resource type', filters.type],
    ['Subject', filters.subject],
    ['Grade level', filters.grade],
    ['Department', filters.dept],
    ['Order', filters.sort],
  ] as const;
  return (
    <Sheet visible={visible} title="Filter resources" onClose={onClose}>
      <View style={styles.sheet}>
        {rows.map(([label, [value, set, options]]) => (
          <SelectBox key={label} label={label} value={value} options={options} onChange={set} />
        ))}
        <Button label="Show resources" icon="check" onPress={onClose} />
      </View>
    </Sheet>
  );
}

/** Upload Resource and Choose Files: one file at a time, up to 100 MB. */
export function UploadSheet({ visible, folders, act, onClose }: { visible: boolean; folders: readonly Named[]; act: LibraryActions; onClose: () => void }) {
  const [file, setFile] = useState<PickedFile | null>(null);
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState(KIND_LABEL.textbook as string);
  const [level, setLevel] = useState(ANY_LEVEL);
  const [folder, setFolder] = useState(NO_FOLDER);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const choose = async () => {
    if (!pickUpload) return;
    const picked = await pickUpload(ACCEPT);
    if (!picked) return;
    setFile(picked);
    if (!title) setTitle(titleOf(picked.name));
  };
  const close = () => {
    setFile(null);
    setTitle('');
    setProblem('');
    onClose();
  };
  const send = async () => {
    if (!file || !title.trim()) {
      setProblem('Choose a file and give it a title.');
      return;
    }
    setBusy(true);
    const r = await act.upload(file, {
      title: title.trim(),
      kind: KINDS.find(([, label]) => label === kind)?.[0] ?? 'textbook',
      level: LEVELS.find(([, label]) => label === level)?.[0],
      folder: folders.find((f) => f.name === folder)?.id,
    });
    setBusy(false);
    if (!r.data) {
      setProblem(r.error ?? '');
      return;
    }
    toast(`“${r.data.title}” is in your school library. Share it from its options when it is ready for teachers or classes.`);
    close();
  };
  return (
    <Sheet visible={visible} title="Upload Resource" onClose={close}>
      <View style={styles.sheet}>
        {pickUpload ? (
          <Button label={file ? file.name : 'Choose File'} icon="upload" variant="secondary" onPress={() => void choose()} />
        ) : (
          <Text style={styles.note}>Upload files from Maple on the web for now; the phone apps can’t open files yet.</Text>
        )}
        <Text style={styles.note}>PDF, Word (.docx), PowerPoint (.pptx), Excel (.xlsx), pictures or MP4, up to 100 MB.</Text>
        <Input label="Title" value={title} onChangeText={setTitle} placeholder="P7 English Past Paper 2024" />
        <SelectBox label="Kind" value={kind} options={KINDS.map(([, label]) => label)} onChange={setKind} />
        <SelectBox label="Level" value={level} options={[ANY_LEVEL, ...LEVELS.map(([, label]) => label)]} onChange={setLevel} />
        <SelectBox label="Folder" value={folder} options={[NO_FOLDER, ...folders.map((f) => f.name)]} onChange={setFolder} />
        {problem ? <ErrorText message={problem} /> : null}
        <Button label="Upload" icon="upload" busy={busy} onPress={() => void send()} />
      </View>
    </Sheet>
  );
}

export interface ShareOptions {
  departments: readonly Named[];
  teachers: readonly Named[];
  classes: readonly Named[];
}

/** A resource's options: rename, move, share, download and move to the trash. */
export function ResourceSheet({
  resource,
  folders,
  options,
  act,
  onDownload,
  onClose,
}: {
  resource: ApiResource | null;
  folders: readonly Named[];
  options: ShareOptions;
  act: LibraryActions;
  onDownload: (id: string, title: string) => void;
  onClose: () => void;
}) {
  const [r, setR] = useState(resource);
  const [title, setTitle] = useState(resource?.title ?? '');
  const [folder, setFolder] = useState(folders.find((f) => f.id === resource?.folder_id)?.name ?? NO_FOLDER);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState('');
  if (!r) return null;
  const edit = async (label: string, change: Parameters<LibraryActions['edit']>[1], said: string) => {
    setBusy(label);
    const a = await act.edit(r.id, change);
    setBusy('');
    if (!a.data) return toast(a.error ?? '');
    setR(a.data);
    toast(said);
  };
  const share = async (audience: Audience, change: { on?: boolean; targets?: number[] }, said: string) => {
    const a = await act.share(r.id, audience, change);
    if (!a.data) return toast(a.error ?? '');
    setR(a.data);
    toast(said);
  };
  const toggle = (list: readonly number[], id: number) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  const group = (label: string, audience: Exclude<Audience, 'all_teachers'>, choices: readonly Named[]) => (
    <View style={styles.group}>
      <Text style={styles.label}>{label}</Text>
      {choices.length ? (
        <ChipRow>
          {choices.map((c) => {
            const on = r.shares[audience].includes(c.id);
            return (
              <Chip
                key={c.id}
                label={c.name}
                selected={on}
                onPress={() => void share(audience, { targets: toggle(r.shares[audience], c.id) }, on ? `No longer shared with ${c.name}.` : `Shared with ${c.name}.`)}
              />
            );
          })}
        </ChipRow>
      ) : (
        <Text style={styles.note}>None at your school yet.</Text>
      )}
    </View>
  );
  const trash = async () => {
    if (!confirm) return setConfirm(true);
    setBusy('trash');
    const a = await act.trash(r.id);
    setBusy('');
    if (a.error) return toast(a.error);
    toast(`“${r.title}” is in the trash. No one it was shared with sees it now.`);
    onClose();
  };
  return (
    <Sheet visible title={r.title} onClose={onClose}>
      <View style={styles.sheet}>
        <Text style={styles.line}>{`${r.format}  ·  ${KIND_LABEL[r.kind]}${r.level ? `  ·  ${LEVEL_LABEL[r.level]}` : ''}  ·  ${r.downloads} downloads`}</Text>
        <Input label="Title" value={title} onChangeText={setTitle} />
        <Button label="Rename" icon="edit" variant="secondary" busy={busy === 'rename'} onPress={() => void edit('rename', { title }, 'Renamed.')} />
        <SelectBox label="Folder" value={folder} options={[NO_FOLDER, ...folders.map((f) => f.name)]} onChange={setFolder} />
        <Button
          label="Move"
          icon="folder"
          variant="secondary"
          busy={busy === 'move'}
          onPress={() => void edit('move', { folder_id: folders.find((f) => f.name === folder)?.id ?? 0 }, folder === NO_FOLDER ? 'Taken out of its folder.' : `Moved to ${folder}.`)}
        />
        <View style={styles.group}>
          <Text style={styles.label}>All Teachers</Text>
          <ChipRow>
            <Chip
              label={r.shares.all_teachers ? 'Shared with every teacher' : 'Share with every teacher'}
              selected={r.shares.all_teachers}
              onPress={() => void share('all_teachers', { on: !r.shares.all_teachers }, r.shares.all_teachers ? 'No longer shared with every teacher.' : 'Every teacher finds it under Shared with Me.')}
            />
          </ChipRow>
        </View>
        {group('By Department', 'department', options.departments)}
        {group('Specific Teachers', 'teachers', options.teachers)}
        {group('Students (Read Only)', 'classes', options.classes)}
        {group('Parents (Read Only)', 'parents', options.classes)}
        <Text style={styles.note}>Learners see PDFs in their library. A class’s parents and learners see the same items.</Text>
        <Button label="Download" icon="download" variant="secondary" onPress={() => onDownload(r.id, r.title)} />
        <Button label={confirm ? 'Move to trash: are you sure?' : 'Move to Trash'} icon="trash" variant="secondary" busy={busy === 'trash'} onPress={() => void trash()} />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  sheet: { gap: 12 },
  group: { gap: 6 },
  label: { fontSize: 13, fontWeight: '700', color: NAVY },
  line: { fontSize: 13, color: BODY },
  note: { fontSize: 12.5, color: BODY },
});
