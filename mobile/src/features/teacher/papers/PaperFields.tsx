/** Whom an uploaded past paper is for and which paper it is, asked wherever a teacher uploads one. */
import { Text } from 'react-native';

import { ui } from '@/features/learner/activity/page-style';
import { TextBox } from '@/features/learner/activity/parts';
import { Half, Pair } from '@/features/teacher/activity-form/form-parts';
import { SelectBox } from '@/features/teacher/marking/marking-parts';

import { changedUpload, KEEP, type PaperClass, paperKinds, paperPlaces, type PaperUpload } from './paper-upload';

interface Props {
  readonly value: PaperUpload;
  readonly classes: readonly PaperClass[];
  /** Offers to keep it in the teacher's library only. */
  readonly keeps?: boolean;
  readonly onChange: (next: PaperUpload) => void;
}

export function PaperFields({ value, classes, keeps = false, onChange }: Props) {
  const change = (patch: Partial<PaperUpload>) => onChange(changedUpload(value, patch, classes));
  const places = [...paperPlaces(classes), ...(keeps ? [{ key: KEEP, label: 'Keep it in my library only' }] : [])];
  const forClass = value.place !== '' && value.place !== KEEP;
  return (
    <>
      <SelectBox showLabel label="Who it is for" value={value.place} options={places} onChange={(place) => change({ place })} />
      {forClass ? (
        <>
          <Text style={ui.quiet}>It goes on the Past Papers page of every learner taking this subject in this class level, marked as added by you.</Text>
          <Pair>
            <Half>
              <SelectBox showLabel label="Kind of paper" value={value.kind} options={paperKinds(value, classes)} onChange={(kind) => change({ kind })} />
            </Half>
            <Half>
              <TextBox label="Year" value={value.year} onChangeText={(year) => change({ year })} keyboardType="number-pad" maxLength={4} placeholder="e.g. 2023" />
            </Half>
          </Pair>
          <TextBox label="Which paper" value={value.name} onChangeText={(name) => change({ name })} maxLength={40} placeholder="e.g. Paper 1" />
          <Pair>
            <Half>
              <TextBox label="Time in minutes" value={value.minutes} onChangeText={(minutes) => change({ minutes })} keyboardType="number-pad" maxLength={3} placeholder="e.g. 150" />
            </Half>
            <Half>
              <TextBox label="Total marks" value={value.marks} onChangeText={(marks) => change({ marks })} keyboardType="number-pad" maxLength={3} placeholder="e.g. 100" />
            </Half>
          </Pair>
        </>
      ) : null}
    </>
  );
}
