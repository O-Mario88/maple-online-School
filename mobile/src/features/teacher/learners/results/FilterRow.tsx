/** The filters over the results tabs on Students: the class, the subject, one more, and the rest in a small box. */
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui';
import { Space } from '@/constants/maple';
import { Drawer, SelectBox } from '@/features/teacher/marking/marking-parts';

import { BoxFace, FilterBox, filterSlot } from './parts';
import { type Choice, type Filters, groupChoices, type Results, subjectChoices } from './results-data';

export interface FilterChoice {
  readonly key: Exclude<keyof Filters, 'group' | 'subject'>;
  readonly label: string;
  readonly choices: readonly Choice[];
}

interface Props {
  readonly classes: Results['classes'];
  /** The third box. */
  readonly third: FilterChoice;
  readonly filters: Filters;
  readonly onFilters: (f: Filters) => void;
  readonly more: readonly FilterChoice[];
}

export function FilterRow({ classes, third, filters: f, onFilters, more }: Props) {
  const [open, setOpen] = useState(false);
  const held = more.filter((m) => f[m.key] !== '').length;
  const pick = (part: Partial<Filters>) => onFilters({ ...f, ...part });
  return (
    <View style={st.row}>
      <FilterBox label="Class" choices={groupChoices(classes)} chosen={f.group} onPick={(group) => pick({ group })} />
      <FilterBox label="Subject" choices={subjectChoices(classes)} chosen={f.subject} onPick={(subject) => pick({ subject })} />
      <FilterBox label={third.label} choices={third.choices} chosen={f[third.key]} onPick={(v) => pick({ [third.key]: v })} />
      <Pressable style={filterSlot} onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={held ? `More filters, ${held} on` : 'More filters'}>
        <BoxFace words={held ? `More filters (${held})` : 'More filters'} />
      </Pressable>
      <Drawer visible={open} title="More filters" onClose={() => setOpen(false)} footer={<Button label="Show the results" block onPress={() => setOpen(false)} />}>
        {more.map((m) => (
          <SelectBox key={m.key} label={m.label} showLabel value={f[m.key]} options={m.choices} onChange={(v) => pick({ [m.key]: v })} />
        ))}
        {held ? <Button label="Clear these filters" variant="secondary" block onPress={() => pick(Object.fromEntries(more.map((m) => [m.key, ''])))} /> : null}
      </Drawer>
    </View>
  );
}

const st = StyleSheet.create({ row: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm } });
