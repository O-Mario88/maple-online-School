/** Edit School Prospectus's forms: people, a project, a file, the facilities, sports and clubs, and a year's results. */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Tap } from '@/components/ui';
import { Sheet, SheetButton } from '@/components/ui/Sheet';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { type Saved, type SheetProps, useSave } from '@/features/school/exams/form';
import { Choice, Choices, FormLabel, FormMessage, FormRow, Input, OutlineButton, PrimaryButton } from '@/features/shared/DesignForm';
import { FormSheet } from '@/features/shared/FormSheet';

import { type Content, type Facility, type FileUse, GRADED_EXAM, type Project, type ProspectusEditorInput, putAt, removeAt, type Resource, type ResultForm, resultToSend, type ResultToSend } from './prospectusEditor';

/** A file the person chose, once Maple holds it. */
export interface Uploaded {
  id: string;
  name: string;
  type: string;
  size: number;
  /** Where this device can draw it from. */
  uri: string;
}

/** Chooses a file and sends it: nothing when none was chosen, or why it was refused. */
export type Upload = (use: FileUse) => Promise<Uploaded | string | null>;

const PHOTO_LINE = 'JPG, PNG or WebP, up to 5 MB.';

/** A button that chooses and sends a file, with its name once it is there. */
function FilePick({ label, line, name, use, upload, onFile }: { label: string; line: string; name: string; use: FileUse; upload: Upload; onFile: (f: Uploaded) => void }) {
  const [problem, setProblem] = useState('');
  const choose = async () => {
    const out = await upload(use);
    if (typeof out === 'string') return setProblem(out);
    setProblem('');
    if (out) onFile(out);
  };
  return (
    <View style={s.pick}>
      <OutlineButton label={name ? `Replace ${label}` : `Choose ${label}`} onPress={choose} />
      <Text style={s.small}>{name || line}</Text>
      <FormMessage text={problem} />
    </View>
  );
}

const whole = (v: string) => (/^\d+$/.test(v.trim()) ? Number(v.trim()) : null);

export function PeopleSheet({ content, ...on }: SheetProps<{ students: number; staff: number }> & { content: Content }) {
  const { problem, save } = useSave(on);
  const [students, setStudents] = useState(content.students ? String(content.students) : '');
  const [staff, setStaff] = useState(content.staff ? String(content.staff) : '');
  const check = () => {
    const [n, m] = [whole(students), whole(staff)];
    return n && m ? { students: n, staff: m } : 'Give the number of students and of teaching staff.';
  };
  return (
    <FormSheet visible title="Students and staff" onClose={on.onClose}>
      <FormRow>
        <Input label="Total students" value={students} onChangeText={setStudents} keyboardType="number-pad" maxLength={6} />
        <Input label="Teaching staff" value={staff} onChangeText={setStaff} keyboardType="number-pad" maxLength={6} />
      </FormRow>
      <FormMessage text={problem} />
      <PrimaryButton label="Save" onPress={() => save(check())} />
    </FormSheet>
  );
}

export function ProjectSheet({ project, upload, ...on }: SheetProps<Project> & { project: Project | null; upload: Upload }) {
  const { problem, save } = useSave(on);
  const [p, setP] = useState<Project>(project ?? { title: '', area: '', class_label: '', photo: '', photo_url: null, published: true });
  const [photo, setPhoto] = useState(project?.photo ? 'The picture it has now' : '');
  const [allowed, setAllowed] = useState(true);
  const check = () => {
    if (!p.title.trim()) return 'Give the project a name.';
    if (!allowed) return 'Confirm that everyone who can be recognised in the picture may be shown.';
    return { ...p, title: p.title.trim() };
  };
  return (
    <FormSheet visible title={project ? 'Edit project' : 'Add project'} onClose={on.onClose}>
      <FormRow>
        <Input label="Project name" value={p.title} onChangeText={(title) => setP({ ...p, title })} maxLength={120} />
      </FormRow>
      <FormRow>
        <Input label="Learning area" value={p.area} onChangeText={(area) => setP({ ...p, area })} maxLength={60} placeholder="Agriculture" />
        <Input label="Class" value={p.class_label} onChangeText={(class_label) => setP({ ...p, class_label })} maxLength={40} placeholder="Senior 3" />
      </FormRow>
      <FilePick
        label="picture"
        line={PHOTO_LINE}
        name={photo}
        use="photo"
        upload={upload}
        onFile={(f) => {
          setP({ ...p, photo: `media:${f.id}`, photo_url: f.uri });
          setPhoto(f.name);
          setAllowed(false);
        }}
      />
      {photo ? (
        <Choices multiple>
          <Choice multiple label="Everyone recognisable in it, and their parents, agreed to be shown" on={allowed} onPress={() => setAllowed(!allowed)} />
        </Choices>
      ) : null}
      <FormLabel>On your public profile</FormLabel>
      <Choices>
        <Choice label="Published" on={p.published} onPress={() => setP({ ...p, published: true })} />
        <Choice label="Hidden" on={!p.published} onPress={() => setP({ ...p, published: false })} />
      </Choices>
      <FormMessage text={problem} />
      <PrimaryButton label="Save" onPress={() => save(check())} />
    </FormSheet>
  );
}

export function ResourceSheet({ resource, upload, ...on }: SheetProps<Resource> & { resource: Resource | null; upload: Upload }) {
  const { problem, save } = useSave(on);
  const [r, setR] = useState<Resource>(resource ?? { title: '', media: '', file_name: '', content_type: '', size_bytes: 0, updated_at: new Date().toISOString(), url: '' });
  const check = () => {
    if (!r.title.trim()) return 'Give the file a title families will understand.';
    return r.media ? { ...r, title: r.title.trim() } : 'Choose the file.';
  };
  return (
    <FormSheet visible title={resource ? 'Edit resource' : 'Add resource'} onClose={on.onClose}>
      <FormRow>
        <Input label="Title" value={r.title} onChangeText={(title) => setR({ ...r, title })} maxLength={120} placeholder="Parent and student handbook" />
      </FormRow>
      <FilePick label="file" line="PDF or ZIP, up to 25 MB. Anyone who opens your profile can download it." name={r.file_name} use="resource" upload={upload} onFile={(f) => setR({ ...r, media: f.id, file_name: f.name, content_type: f.type, size_bytes: f.size })} />
      <FormMessage text={problem} />
      <PrimaryButton label="Save" onPress={() => save(check())} />
    </FormSheet>
  );
}

export function FacilitySheet({ facility, upload, onRemove, ...on }: SheetProps<Facility> & { facility: Facility | null; upload: Upload; onRemove?: () => Saved }) {
  const { problem, save } = useSave(on);
  const [f, setF] = useState<Facility>(facility ?? { title: '', photo: '', photo_url: null, available: true });
  const [photo, setPhoto] = useState(facility?.photo ? 'The picture it has now' : '');
  const [stuck, setStuck] = useState('');
  const remove = async () => {
    const refused = await onRemove?.();
    if (refused) return setStuck(refused);
    return on.onClose();
  };
  return (
    <FormSheet visible title={facility ? 'Edit facility' : 'Add facility'} onClose={on.onClose}>
      <FormRow>
        <Input label="Name" value={f.title} onChangeText={(title) => setF({ ...f, title })} maxLength={80} placeholder="Science laboratory" />
      </FormRow>
      <FilePick
        label="picture"
        line={PHOTO_LINE}
        name={photo}
        use="photo"
        upload={upload}
        onFile={(x) => {
          setF({ ...f, photo: `media:${x.id}`, photo_url: x.uri });
          setPhoto(x.name);
        }}
      />
      <FormLabel>Open to learners now</FormLabel>
      <Choices>
        <Choice label="Available" on={f.available} onPress={() => setF({ ...f, available: true })} />
        <Choice label="Closed" on={!f.available} onPress={() => setF({ ...f, available: false })} />
      </Choices>
      <FormMessage text={problem || stuck} />
      <PrimaryButton label="Save" onPress={() => save(f.title.trim() ? { ...f, title: f.title.trim() } : 'Give the facility a name.')} />
      {onRemove ? <OutlineButton label="Remove this facility" onPress={remove} /> : null}
    </FormSheet>
  );
}

/** Every facility, to change one or add another. */
export function FacilitiesSheet({ facilities, onOpen, onClose }: { facilities: readonly Facility[]; onOpen: (at: number | null) => void; onClose: () => void }) {
  return (
    <FormSheet visible title="Facilities" onClose={onClose}>
      {facilities.length ? null : <Text style={s.small}>None yet. Add the places your learners use.</Text>}
      {facilities.map((f, i) => (
        <Tap key={f.title} label={`Change ${f.title}`} onPress={() => onOpen(i)} style={s.line} hoverStyle={s.hover}>
          <View style={s.fill}>
            <Text style={s.strong}>{f.title}</Text>
            <Text style={s.small}>{f.available ? 'Available' : 'Closed'}</Text>
          </View>
          <Icon name="edit" size={18} color={Maple.blue} />
        </Tap>
      ))}
      <PrimaryButton label="Add facility" onPress={() => onOpen(null)} />
    </FormSheet>
  );
}

function ListEditor({ label, placeholder, items, onChange }: { label: string; placeholder: string; items: readonly string[]; onChange: (next: string[]) => void }) {
  const [text, setText] = useState('');
  const [problem, setProblem] = useState('');
  const add = () => {
    const name = text.trim();
    if (!name) return setProblem('Write a name first, then add it.');
    setProblem('');
    setText('');
    if (items.some((x) => x.toLowerCase() === name.toLowerCase())) return setProblem(`${name} is already there.`);
    return onChange(putAt(items, null, name));
  };
  return (
    <>
      <FormLabel>{label}</FormLabel>
      <View style={s.chips}>
        {items.map((x, i) => (
          <Tap key={x} label={`Remove ${x}`} onPress={() => onChange(removeAt(items, i))} style={s.chip} hoverStyle={s.hover}>
            <Text style={s.small}>{x}</Text>
            <Icon name="close" size={14} color={Maple.body} />
          </Tap>
        ))}
      </View>
      <FormRow>
        <Input label={`Add to your ${label.toLowerCase()}`} value={text} onChangeText={setText} onSubmitEditing={add} submitBehavior="submit" maxLength={60} placeholder={placeholder} />
      </FormRow>
      <FormMessage text={problem} />
      <OutlineButton label={`Add to ${label.toLowerCase()}`} onPress={add} />
    </>
  );
}

export function ActivitiesSheet({ content, ...on }: SheetProps<{ sports: string[]; clubs: string[] }> & { content: Content }) {
  const { problem, save } = useSave(on);
  const [sports, setSports] = useState(content.sports);
  const [clubs, setClubs] = useState(content.clubs);
  return (
    <FormSheet visible title="Sports and clubs" onClose={on.onClose}>
      <ListEditor label="Sports" placeholder="Volleyball" items={sports} onChange={setSports} />
      <ListEditor label="Clubs" placeholder="Drama" items={clubs} onChange={setClubs} />
      <FormMessage text={problem} />
      <PrimaryButton label="Save" onPress={() => save({ sports, clubs })} />
    </FormSheet>
  );
}

const EMPTY: Omit<ResultForm, 'exam'> = { year: '', candidates: '', distinctions: '', credits: '', passes: '', passRate: '', mean: '', transition: '', source: '', fileName: '' };

export function ResultSheet({ exams, upload, ...on }: SheetProps<{ results: ResultToSend; media: string }> & { exams: ProspectusEditorInput['exams']; upload: Upload }) {
  const { problem, save } = useSave(on);
  const [f, setF] = useState<ResultForm>({ ...EMPTY, exam: exams.find((e) => e.code === GRADED_EXAM)?.code ?? exams[0]?.code ?? '' });
  const [media, setMedia] = useState('');
  const field = (key: keyof ResultForm) => ({ value: f[key], onChangeText: (v: string) => setF({ ...f, [key]: v }) });
  const graded = f.exam === GRADED_EXAM;
  const check = () => {
    const results = resultToSend(f, new Date().getFullYear());
    return typeof results === 'string' ? results : { results, media };
  };
  return (
    <FormSheet visible title="Upload results and evidence" onClose={on.onClose}>
      <Text style={s.small}>Give the cohort’s totals only, never a learner’s name. They appear on your profile once Maple has checked them.</Text>
      <FormLabel>Examination</FormLabel>
      <Choices>
        {exams.map((e) => (
          <Choice key={e.code} label={e.code} on={e.code === f.exam} onPress={() => setF({ ...f, exam: e.code })} />
        ))}
      </Choices>
      <FormRow>
        <Input label="Year" {...field('year')} keyboardType="number-pad" maxLength={4} placeholder="2025" />
        <Input label={graded ? 'Candidates' : 'Candidates (if you have them)'} {...field('candidates')} keyboardType="number-pad" maxLength={6} />
      </FormRow>
      {graded ? (
        <FormRow>
          <Input label="Distinctions (1–2)" {...field('distinctions')} keyboardType="number-pad" maxLength={6} />
          <Input label="Credits (3–6)" {...field('credits')} keyboardType="number-pad" maxLength={6} />
          <Input label="Passes (7–8)" {...field('passes')} keyboardType="number-pad" maxLength={6} />
        </FormRow>
      ) : (
        <FormRow>
          <Input label="Pass rate (%)" {...field('passRate')} keyboardType="number-pad" maxLength={3} />
        </FormRow>
      )}
      <FormRow>
        <Input label="Mean grade (optional)" {...field('mean')} maxLength={20} placeholder="C4 (3.7)" />
        <Input label="Went on to the next level, % (optional)" {...field('transition')} keyboardType="decimal-pad" maxLength={5} placeholder="94.5" />
      </FormRow>
      <FormRow>
        <Input label="Where the results come from" {...field('source')} maxLength={200} placeholder="UNEB UCE 2025" />
      </FormRow>
      <FilePick
        label="certificate or results sheet"
        line="PDF or picture, up to 5 MB."
        name={f.fileName}
        use="evidence"
        upload={upload}
        onFile={(x) => {
          setMedia(x.id);
          setF({ ...f, fileName: x.name });
        }}
      />
      <FormMessage text={problem} />
      <PrimaryButton label="Send to Maple" onPress={() => save(check())} />
    </FormSheet>
  );
}

export interface MenuItem {
  label: string;
  onPress: () => unknown;
}

/** What can be done with one project or file. */
export function MenuSheet({ title, items, onClose }: { title: string; items: readonly MenuItem[]; onClose: () => void }) {
  return (
    <Sheet visible title={title} onClose={onClose}>
      {items.map((x) => (
        <SheetButton key={x.label} label={x.label} onPress={() => void x.onPress()} />
      ))}
    </Sheet>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  small: { ...TypeScale.meta, color: Maple.body },
  strong: { ...TypeScale.button, color: Maple.navy },
  hover: { backgroundColor: Maple.blueSoft },
  pick: { alignItems: 'flex-start', gap: Space.xxs },
  line: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 48, borderBottomWidth: 1, borderBottomColor: Maple.border },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  chip: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, minHeight: 36, paddingHorizontal: Space.sm, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.control },
});
