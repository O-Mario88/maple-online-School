/**
 * Step 3, Qualifications (Dec 2026 reference 30): qualifications, certificates and places taught, each a
 * list of rows (one blank row is shown until the first is filled), and the supporting documents. The
 * documents are the same ones step 4 asks for, so nothing is uploaded twice.
 */
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Tap } from '@/components/ui';
import { ControlHeight, IconSize, Maple, Radii, Space, TypeScale } from '@/constants/maple';

import { addRow, BLANK_CERTIFICATE, BLANK_EDUCATION, BLANK_WORK, DEGREES, type DocumentKind, MAX_ROWS, removeRow, setRow } from './application';
import { Cols, DocumentRows, OutlineButton, Panel, Select, TextBox, UploadTile } from './FormParts';
import type { StepProps, Uploads } from './step-props';

const YEAR_WIDTH = 150;

/** A year typed as digits: 0 (not given) until it has any. */
const yearOf = (text: string) => Number(text.replace(/\D/g, '').slice(0, 4)) || 0;
const yearText = (year: number) => (year ? String(year) : '');

function RemoveRow({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Tap label={label} onPress={onPress} style={s.remove} hoverStyle={s.removeHover}>
      <Icon name="trash" size={IconSize.inline} color={Maple.secondary} />
    </Tap>
  );
}

interface YearProps {
  label: string;
  shown: string;
  required?: boolean;
  value: number;
  onChange: (year: number) => void;
  placeholder?: string;
}

function Year({ label, shown, required = false, value, onChange, placeholder = 'Select year' }: YearProps) {
  return (
    <View style={s.year}>
      <TextBox label={label} shown={shown} required={required} icon="calendar" value={yearText(value)} onChange={(t) => onChange(yearOf(t))} placeholder={placeholder} keyboardType="number-pad" maxLength={4} />
    </View>
  );
}

/** The rows shown: those answered, or one blank row to start from. */
const shown = <T,>(rows: readonly T[], blank: T): readonly T[] => (rows.length > 0 ? rows : [blank]);

export function DocumentTiles({ kinds, application, uploads }: { kinds: readonly { kind: DocumentKind; title: string }[]; application: StepProps['application']; uploads: Uploads }) {
  return (
    <View style={s.tiles}>
      {kinds.map(({ kind, title }) => (
        <View key={kind} style={s.tile}>
          <UploadTile title={title} busy={uploads.busy === kind} onPress={uploads.pick ? () => uploads.pick?.(kind) : undefined} />
          <DocumentRows docs={application.documents.filter((d) => d.kind === kind)} onRemove={uploads.remove} />
        </View>
      ))}
    </View>
  );
}

const SUPPORTING: readonly { kind: DocumentKind; title: string }[] = [
  { kind: 'academic', title: 'Academic Certificate(s)' },
  { kind: 'teaching_license', title: 'Teaching License / Registration' },
  { kind: 'other', title: 'Other Relevant Certificate(s)' },
];

export function StepQualifications({ answers: a, change, application, uploads }: StepProps) {
  const education = shown(a.education, BLANK_EDUCATION);
  const certificates = shown(a.certificates, BLANK_CERTIFICATE);
  const work = shown(a.work, BLANK_WORK);
  return (
    <View style={s.stack}>
      <Panel icon="library" title="Education Qualifications" required sub="Add your highest and relevant academic qualifications.">
        {education.map((e, i) => (
          <View key={i} style={s.row}>
            <View style={s.grow}>
              <Cols min={180}>
                <Select label={`Qualification Level ${i + 1}`} shown="Qualification Level" required value={e.level} choices={DEGREES} placeholder="Select qualification level" onChange={(level) => change({ education: setRow(education, i, { level }) })} />
                <TextBox label={`Qualification / Degree Title ${i + 1}`} shown="Qualification / Degree Title" required value={e.title} onChange={(title) => change({ education: setRow(education, i, { title }) })} placeholder="e.g., BSc. Education" maxLength={120} />
                <TextBox label={`Institution ${i + 1}`} shown="Institution" required value={e.institution} onChange={(institution) => change({ education: setRow(education, i, { institution }) })} placeholder="Enter institution name" maxLength={120} />
              </Cols>
            </View>
            <Year label={`Year Completed ${i + 1}`} shown="Year Completed" required value={e.year} onChange={(year) => change({ education: setRow(education, i, { year }) })} />
            <RemoveRow label={`Remove qualification ${i + 1}`} onPress={() => change({ education: removeRow(a.education, i) })} />
          </View>
        ))}
        {a.education.length < MAX_ROWS ? <OutlineButton label="Add Another Qualification" icon="plus" onPress={() => change({ education: addRow(education, BLANK_EDUCATION) })} /> : null}
      </Panel>
      <Cols min={360}>
        <Panel icon="award" title="Certifications & Licenses" sub="Add any relevant teaching certificates, licenses or professional training (e.g., Teaching License, ICT in Education, Curricular Training).">
          {certificates.map((c, i) => (
            <View key={i} style={s.row}>
              <View style={s.grow}>
                <TextBox label={`Certificate Name ${i + 1}`} shown="Certificate Name" value={c.name} onChange={(name) => change({ certificates: setRow(certificates, i, { name }) })} placeholder="e.g., Teaching License" maxLength={120} />
              </View>
              <Year label={`Certificate year ${i + 1}`} shown="Year" value={c.year} onChange={(year) => change({ certificates: setRow(certificates, i, { year }) })} />
              <RemoveRow label={`Remove certificate ${i + 1}`} onPress={() => change({ certificates: removeRow(a.certificates, i) })} />
            </View>
          ))}
          {a.certificates.length < MAX_ROWS ? <OutlineButton label="Add Another Certificate" icon="plus" onPress={() => change({ certificates: addRow(certificates, BLANK_CERTIFICATE) })} /> : null}
        </Panel>
        <Panel icon="briefcase" title="Teaching Experience" required sub="Share your teaching experience (school, institution or online).">
          {work.map((w, i) => (
            <View key={i} style={s.workRow}>
              <Cols min={160}>
                <TextBox label={`Institution / Organization ${i + 1}`} shown="Institution / Organization" required value={w.institution} onChange={(institution) => change({ work: setRow(work, i, { institution }) })} placeholder="e.g., Greenhill High School" maxLength={120} />
                <TextBox label={`Role / Subject(s) ${i + 1}`} shown="Role / Subject(s)" required value={w.role} onChange={(role) => change({ work: setRow(work, i, { role }) })} placeholder="e.g., Mathematics Teacher" maxLength={120} />
              </Cols>
              <View style={s.row}>
                <Year label={`From ${i + 1}`} shown="From" required value={w.from} onChange={(from) => change({ work: setRow(work, i, { from }) })} placeholder="Year" />
                <Year label={`To ${i + 1} (leave empty if you still teach there)`} shown="To" value={w.to} onChange={(to) => change({ work: setRow(work, i, { to }) })} placeholder="Now" />
                <RemoveRow label={`Remove teaching experience ${i + 1}`} onPress={() => change({ work: removeRow(a.work, i) })} />
              </View>
            </View>
          ))}
          {a.work.length < MAX_ROWS ? <OutlineButton label="Add Another Experience" icon="plus" onPress={() => change({ work: addRow(work, BLANK_WORK) })} /> : null}
        </Panel>
      </Cols>
      <Panel icon="paperclip" title="Supporting Documents" required sub="Upload clear, legible copies of your academic certificates, licenses and other relevant documents.">
        <DocumentTiles kinds={SUPPORTING} application={application} uploads={uploads} />
        <Text style={s.note}>An academic certificate is required; the others are optional.</Text>
      </Panel>
    </View>
  );
}

const s = StyleSheet.create({
  stack: { gap: Space.md },
  grow: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: Space.sm, flexWrap: 'wrap' },
  workRow: { gap: Space.sm, paddingBottom: Space.sm, borderBottomWidth: 1, borderBottomColor: Maple.border },
  year: { width: YEAR_WIDTH },
  remove: { width: ControlHeight.touch, height: ControlHeight.touch, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.control },
  removeHover: { backgroundColor: Maple.subtle },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.md },
  tile: { flexGrow: 1, flexBasis: 220, gap: Space.xs },
  note: { ...TypeScale.meta, color: Maple.secondary },
});
