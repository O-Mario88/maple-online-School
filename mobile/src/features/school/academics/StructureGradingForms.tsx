/** The Academic Structure page's forms for a grading scale and a competency framework. */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Maple, Space, TypeScale } from '@/constants/maple';
import { Choice, Choices, FormLabel, FormMessage, FormRow, Input, OutlineButton, PrimaryButton } from '@/features/shared/DesignForm';

import { FRAMEWORK_USES, SCALE_KINDS, sourceLabel, type StructureFramework, type StructureScale } from './structure';
import { type FormProps, useSend, YesNo } from './StructureForms';

interface BandRow {
  label: string;
  min: string;
  max: string;
  descriptor: string;
}

const NEW_BAND: BandRow = { label: '', min: '', max: '', descriptor: '' };
const whole = (v: string) => /^\d{1,3}$/.test(v.trim());

function LevelChoices({ s, value, onChange }: { s: FormProps['s']; value: number; onChange: (id: number) => void }) {
  return (
    <>
      <FormLabel>Used by</FormLabel>
      <Choices>
        {s.levels.map((l) => (
          <Choice key={l.id} label={l.label} on={value === l.id} onPress={() => onChange(l.id)} />
        ))}
      </Choices>
    </>
  );
}

export function ScaleForm({ s, id, live, onClose }: FormProps) {
  const was = s.scales.find((x) => x.id === id);
  const [name, setName] = useState(was?.name ?? '');
  const [kind, setKind] = useState<StructureScale['kind']>(was?.kind ?? 'letters');
  const [level, setLevel] = useState(was?.level_id ?? s.levels[0]?.id ?? 0);
  const [pass, setPass] = useState(String(was?.pass_mark ?? 50));
  const [active, setActive] = useState(was?.is_active ?? true);
  const [bands, setBands] = useState<BandRow[]>(was ? was.bands.map((b) => ({ label: b.label, min: String(b.min), max: String(b.max), descriptor: b.descriptor })) : [NEW_BAND, NEW_BAND]);
  const { problem, busy, send } = useSend(live, 'scale', id, onClose);
  const setBand = (i: number, next: Partial<BandRow>) => setBands((list) => list.map((b, at) => (at === i ? { ...b, ...next } : b)));
  const save = () => {
    const refused = !name.trim()
      ? 'Give the scale a name.'
      : !whole(pass) || Number(pass) > 100
        ? 'The pass mark is a whole number from 0 to 100.'
        : bands.some((b) => !b.label.trim() || !whole(b.min) || !whole(b.max))
          ? 'Give every band a grade and its lowest and highest mark.'
          : null;
    return send(
      { name: name.trim(), kind, level_id: level, pass_mark: Number(pass), is_active: active, bands: bands.map((b) => ({ label: b.label.trim(), min: Number(b.min), max: Number(b.max), descriptor: b.descriptor.trim() })) },
      `${name.trim()} saved.`,
      refused,
    );
  };
  return (
    <>
      <Input label="Scale name" value={name} onChangeText={setName} placeholder="O-Level Scale" maxLength={80} />
      <FormLabel>Type</FormLabel>
      <Choices>
        {SCALE_KINDS.map((k) => (
          <Choice key={k.key} label={k.label} on={kind === k.key} onPress={() => setKind(k.key)} />
        ))}
      </Choices>
      <LevelChoices s={s} value={level} onChange={setLevel} />
      <Input label="Pass mark (%)" value={pass} onChangeText={setPass} keyboardType="number-pad" maxLength={3} />
      <Text style={st.note}>{`The pass mark is the ordinary pass on report cards. Maple’s mastery threshold stays at ${s.mastery_threshold}%.`}</Text>
      <FormLabel>Score bands, highest first (together they cover 0 to 100)</FormLabel>
      {bands.map((b, i) => (
        <View key={i} style={st.group}>
          <FormRow>
            <Input label={`Band ${i + 1} grade`} value={b.label} onChangeText={(v) => setBand(i, { label: v })} placeholder="A" maxLength={12} />
            <Input label="Lowest mark" accessibilityLabel={`Band ${i + 1} lowest mark`} value={b.min} onChangeText={(v) => setBand(i, { min: v })} keyboardType="number-pad" maxLength={3} />
            <Input label="Highest mark" accessibilityLabel={`Band ${i + 1} highest mark`} value={b.max} onChangeText={(v) => setBand(i, { max: v })} keyboardType="number-pad" maxLength={3} />
          </FormRow>
          <Input label={`Band ${i + 1} descriptor`} value={b.descriptor} onChangeText={(v) => setBand(i, { descriptor: v })} placeholder="Exceeding" maxLength={60} />
          {bands.length > 2 ? <OutlineButton label="Remove" accessibilityLabel={`Remove band ${i + 1}`} onPress={() => setBands((list) => list.filter((_, at) => at !== i))} /> : null}
        </View>
      ))}
      <OutlineButton label="Add a band" onPress={() => setBands((list) => [...list, NEW_BAND])} />
      <YesNo label="Status" yes="In use for this level" no="Not in use" value={active} onChange={setActive} />
      <FormMessage text={problem} />
      <PrimaryButton label={was ? 'Save Scale' : 'Add Scale'} busy={busy} onPress={save} />
    </>
  );
}

interface AreaRow {
  name: string;
  description: string;
}

const NEW_AREA: AreaRow = { name: '', description: '' };

export function FrameworkForm({ s, id, live, onClose }: FormProps) {
  const was = s.frameworks.find((x) => x.id === id);
  const [name, setName] = useState(was?.name ?? '');
  const [source, setSource] = useState<StructureFramework['source']>(was?.source ?? 'school');
  const [level, setLevel] = useState(was?.level_id ?? s.levels[0]?.id ?? 0);
  const [levels, setLevels] = useState((was?.levels ?? ['3', '2', '1']).join(', '));
  const [uses, setUses] = useState<StructureFramework['used_for']>(was?.used_for ?? []);
  const [areas, setAreas] = useState<AreaRow[]>(was ? was.areas.map((a) => ({ name: a.name, description: a.description })) : [NEW_AREA]);
  const [active, setActive] = useState(was?.is_active ?? true);
  const { problem, busy, send } = useSend(live, 'framework', id, onClose);
  const setArea = (i: number, next: Partial<AreaRow>) => setAreas((list) => list.map((a, at) => (at === i ? { ...a, ...next } : a)));
  // The curriculum's score grid and Maple's adaptation keep their wording: a school puts one in or out of use.
  const fixed = was !== undefined && was.source !== 'school';
  const save = () => {
    if (fixed) return send({ is_active: active }, `${was.name} saved.`);
    const kept = areas.filter((a) => a.name.trim());
    const steps = levels.split(',').map((l) => l.trim()).filter(Boolean);
    const refused = !name.trim() ? 'Give the framework a name.' : steps.length < 2 ? 'Give at least two achievement levels, separated by commas.' : kept.length === 0 ? 'Give at least one competency area.' : null;
    return send({ name: name.trim(), source, level_id: level, levels: steps, used_for: uses, is_active: active, areas: kept.map((a) => ({ name: a.name.trim(), description: a.description.trim() })) }, `${name.trim()} saved.`, refused);
  };
  if (fixed)
    return (
      <>
        <Text style={st.note}>{`${was.name} is ${was.source === 'ncdc' ? 'the curriculum’s own score grid' : 'Maple’s adaptation'}, so its areas and levels stay as they are. Your school chooses whether it is in use.`}</Text>
        <YesNo label="Status" yes="In use" no="Not in use" value={active} onChange={setActive} />
        <FormMessage text={problem} />
        <PrimaryButton label="Save Framework" busy={busy} onPress={save} />
      </>
    );
  return (
    <>
      <Input label="Framework name" value={name} onChangeText={setName} placeholder="School Project Rubric" maxLength={80} />
      <FormLabel>Whose it is</FormLabel>
      <Choices>
        {(['school', 'ncdc'] as const).map((k) => (
          <Choice key={k} label={sourceLabel(k, s.school.country)} on={source === k} onPress={() => setSource(k)} />
        ))}
      </Choices>
      <LevelChoices s={s} value={level} onChange={setLevel} />
      <Input label="Achievement levels, highest first" value={levels} onChangeText={setLevels} placeholder="3, 2, 1" maxLength={200} />
      <FormLabel>Used for marking</FormLabel>
      <Choices multiple>
        {FRAMEWORK_USES.map((u) => (
          <Choice key={u.key} multiple label={u.label} on={uses.includes(u.key)} onPress={() => setUses((list) => (list.includes(u.key) ? list.filter((x) => x !== u.key) : [...list, u.key]))} />
        ))}
      </Choices>
      <FormLabel>Competency areas</FormLabel>
      {areas.map((a, i) => (
        <View key={i} style={st.group}>
          <Input label={`Area ${i + 1}`} value={a.name} onChangeText={(v) => setArea(i, { name: v })} placeholder="Accuracy" maxLength={60} />
          <Input label={`Area ${i + 1} description`} value={a.description} onChangeText={(v) => setArea(i, { description: v })} placeholder="What a learner shows in this area" maxLength={300} />
          {areas.length > 1 ? <OutlineButton label="Remove" accessibilityLabel={`Remove area ${i + 1}`} onPress={() => setAreas((list) => list.filter((_, at) => at !== i))} /> : null}
        </View>
      ))}
      <OutlineButton label="Add an area" onPress={() => setAreas((list) => [...list, NEW_AREA])} />
      <YesNo label="Status" yes="In use" no="Not in use" value={active} onChange={setActive} />
      <FormMessage text={problem} />
      <PrimaryButton label={was ? 'Save Framework' : 'Add Framework'} busy={busy} onPress={save} />
    </>
  );
}

const st = StyleSheet.create({
  note: { ...TypeScale.bodySecondary, color: Maple.body },
  group: { gap: Space.xs },
});
