/** Edit School Prospectus's cards (Edwin's School Connect mockup 18): cover and words, statistics, results, projects, files, facilities, sports and clubs. */
import { Children, type ReactNode, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { Button, IconButton, Tap } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { Overlay } from '@/constants/palette';
import type { Pic } from '@/features/learner/exams/examHome';
import { Card, Pill } from '@/features/portal/PortalParts';
import { FormRow, Input, TextArea } from '@/features/shared/DesignForm';
import type { IconName } from '@/lib/icons';

import type { Edit, SaveState } from './draft';
import { ABOUT_MAX, type Activity, type Content, type ProspectusPage, type ProspectusStat, type ResultRow } from './prospectusEditor';

export interface CardActions {
  type: (change: Edit) => void;
  retry: () => void;
  changeCover: () => Promise<void>;
  removeCover: () => void;
  openStat: (key: ProspectusStat['key']) => void;
  addResults: () => void;
  openFile: (url: string, name: string) => void;
  downloadFile: (url: string, name: string) => void;
  addProject: () => void;
  projectMenu: (at: number) => void;
  addResource: () => void;
  resourceMenu: (at: number) => void;
  editFacilities: () => void;
  editFacility: (at: number) => void;
  editActivities: () => void;
}

/** How much room the page has: a phone, a narrow window beside the menu, or a wide one. */
export type Room = 'phone' | 'narrow' | 'wide';

interface CardProps {
  page: ProspectusPage;
  on: CardActions;
  room: Room;
}

function Head({ icon, title, line, right, room }: { icon: IconName; title: string; line?: string; right?: ReactNode; room: Room }) {
  return (
    <View style={[s.head, s.headTop, room === 'phone' && s.headPhone]}>
      <View style={[s.titleRow, room !== 'phone' && s.fill]}>
        <Icon name={icon} size={26} color={Maple.navy} />
        <View style={s.fill}>
          <Text style={s.title} accessibilityRole="header">
            {title}
          </Text>
          {line ? <Text style={s.line}>{line}</Text> : null}
        </View>
      </View>
      {right}
    </View>
  );
}

function Photo({ source, label, icon, tall }: { source?: Pic; label: string; icon: IconName; tall?: boolean }) {
  return (
    <View style={[s.photo, tall && s.photoTall]}>
      {source ? <Image source={source} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityLabel={label} /> : <Icon name={icon} size={28} color={Maple.blueLine} />}
    </View>
  );
}

/** Its children in rows of so many, each as wide as the others. */
function Grid({ columns, children }: { columns: number; children: ReactNode }) {
  const items = Children.toArray(children);
  const rows = Array.from({ length: Math.ceil(items.length / columns) }, (_, r) => items.slice(r * columns, (r + 1) * columns));
  return (
    <View style={s.grid}>
      {rows.map((row, r) => (
        <View key={r} style={s.gridRow}>
          {row}
          {Array.from({ length: columns - row.length }, (_, i) => (
            <View key={`gap-${i}`} style={s.fill} />
          ))}
        </View>
      ))}
    </View>
  );
}

const Nothing = ({ children }: { children: string }) => <Text style={[s.line, s.none]}>{children}</Text>;

function CoverPhoto({ page, on, room }: CardProps) {
  return (
    <View style={[s.cover, room === 'phone' ? s.coverPhone : s.coverDesk]}>
      {page.cover ? <Image source={page.cover} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityLabel={`${page.name} cover photo`} /> : <Icon name="campus" size={56} color={Maple.blueLine} />}
      <View style={s.coverBar}>
        <CoverButton label={page.cover ? 'Change Photo' : 'Add Photo'} icon="image" onPress={on.changeCover} text />
        {page.cover ? <CoverButton label="Remove the cover photo" icon="trash" onPress={on.removeCover} /> : null}
      </View>
    </View>
  );
}

function CoverButton({ label, icon, onPress, text }: { label: string; icon: IconName; onPress: () => unknown; text?: boolean }) {
  return (
    <Tap label={label} onPress={() => void onPress()} style={s.coverButton} hoverStyle={s.coverButtonOn}>
      <Icon name={icon} size={18} color={Maple.white} />
      {text ? <Text style={s.coverText}>{label}</Text> : null}
    </Tap>
  );
}

const SAVE_LINE: Record<SaveState, string> = { saved: '', saving: 'Saving…', failed: 'Not saved.' };

function SavedLine({ state, version, onRetry }: { state: SaveState; version: string; onRetry: () => void }) {
  const line = SAVE_LINE[state] || version;
  return (
    <View style={s.saved} accessibilityLiveRegion="polite">
      <Text style={state === 'failed' ? s.bad : s.small}>{line}</Text>
      {state === 'failed' ? (
        <Tap label="Try saving again" onPress={onRetry} hoverStyle={s.hover}>
          <Text style={s.link}>Try again</Text>
        </Tap>
      ) : null}
    </View>
  );
}

export function WordsCard({ page, content, state, on, room }: CardProps & { content: Content; state: SaveState }) {
  return (
    <Card style={[s.words, room === 'phone' && s.wordsPhone]}>
      <CoverPhoto page={page} on={on} room={room} />
      <View style={room === 'phone' ? s.form : [s.form, s.formDesk]}>
        <FormRow>
          <Input label="Institution Name *" value={content.name} onChangeText={(name) => on.type((c) => ({ ...c, name }))} maxLength={200} />
        </FormRow>
        <FormRow>
          <Input label="Tagline" value={content.tagline} onChangeText={(tagline) => on.type((c) => ({ ...c, tagline }))} maxLength={120} />
        </FormRow>
        <FormRow>
          <TextArea label="About the School (Prospectus Description) *" value={content.about} onChangeText={(about) => on.type((c) => ({ ...c, about }))} maxLength={ABOUT_MAX} />
        </FormRow>
        <View style={s.under}>
          <SavedLine state={state} version={page.version} onRetry={on.retry} />
          <Text style={[s.small, s.counter]}>
            {content.about.length} / {ABOUT_MAX}
          </Text>
        </View>
      </View>
    </Card>
  );
}

export function StatisticsCard({ page, on, room }: CardProps) {
  const { good, label } = page.ready;
  return (
    <Card style={s.card}>
      <View style={s.head}>
        <Icon name="barsUp" size={26} color={Maple.navy} />
        <Text style={[s.title, s.fill]} accessibilityRole="header">
          Institution Statistics
        </Text>
        <View style={s.tight}>
          <Icon name={good ? 'check' : 'alert'} size={18} color={good ? Maple.success : Maple.warningText} />
          <Text style={good ? s.good : s.warn}>{label}</Text>
        </View>
      </View>
      <Grid columns={room === 'narrow' ? 4 : 2}>
        {page.stats.map((x) => (
          <Tap key={x.key} label={`${x.label}: ${x.value}. Change it`} onPress={() => on.openStat(x.key)} style={[s.tile, room !== 'wide' && s.tileTight]} hoverStyle={s.hover}>
            <Icon name={x.icon} size={room === 'wide' ? 32 : 24} color={Maple.navy} />
            <View style={s.fill}>
              <Text style={room === 'wide' ? s.figure : s.figureSmall}>{x.value}</Text>
              <Text style={s.small}>{x.label}</Text>
            </View>
          </Tap>
        ))}
      </Grid>
    </Card>
  );
}

/** How many results show before the rest are asked for. */
const SHOWN_FIRST = 4;

function EvidenceChip({ row, on, tight }: { row: ResultRow; on: CardActions; tight?: boolean }) {
  const { name, url } = row.evidence;
  return (
    <Tap label={`Open ${name}`} onPress={() => on.openFile(url, name)} style={s.chip} hoverStyle={s.hover}>
      {tight ? null : <Icon name="doc" size={16} color={Maple.navy} />}
      <Text style={[s.small, s.shrink]} numberOfLines={1}>
        {name}
      </Text>
      <Icon name="external" size={16} color={Maple.navy} />
    </Tap>
  );
}

const StatusPill = ({ status }: { status: ResultRow['status'] }) => (
  <View style={s.start}>
    <Pill label={status.label} tone={status.tone} icon={status.icon} />
  </View>
);

function ResultPhone({ row, transition, on }: { row: ResultRow; transition: string; on: CardActions }) {
  return (
    <View style={s.resultPhone}>
      <View style={s.head}>
        <Text style={[s.strong, s.fill]}>
          {row.year} · {row.cohort}
        </Text>
        <StatusPill status={row.status} />
      </View>
      <Text style={s.small}>
        {row.candidates} candidates · Mean grade {row.mean}
      </Text>
      <Text style={s.small}>
        {transition}: {row.transition}
      </Text>
      {row.note ? <Text style={s.bad}>{row.note}</Text> : null}
      <View style={s.start}>
        <EvidenceChip row={row} on={on} />
      </View>
    </View>
  );
}

function ResultLine({ row, on, room }: { row: ResultRow; on: CardActions; room: Room }) {
  return (
    <View style={s.trLine}>
      <View style={s.tr}>
        <Text style={[s.strong, s.colYear]}>{row.year}</Text>
        <Text style={[s.cell, s.colCohort]}>{row.cohort}</Text>
        <Text style={[s.cell, s.colCandidates]}>{row.candidates}</Text>
        <Text style={[s.cell, s.colMean]}>{row.mean}</Text>
        <Text style={[s.cell, s.colNext]}>{row.transition}</Text>
        <View style={s.colStatus}>
          <StatusPill status={row.status} />
        </View>
        <View style={s.colFile}>
          <EvidenceChip row={row} on={on} tight={room === 'wide'} />
        </View>
      </View>
      {row.note ? <Text style={[s.bad, s.noteLine]}>{row.note}</Text> : null}
    </View>
  );
}

export function ResultsCard({ page, on, room }: CardProps) {
  const [all, setAll] = useState(false);
  const { line, transition, rows } = page.results;
  const shown = all ? rows : rows.slice(0, SHOWN_FIRST);
  return (
    <Card style={s.card}>
      <Head icon="barsUp" title="Historical Exam Results" line={line} room={room} right={<Button label="Upload Evidence" icon="upload" variant="secondary" compact block={room === 'phone'} onPress={on.addResults} />} />
      <View style={s.table}>
        {room === 'phone' || !rows.length ? null : (
          <View style={[s.tr, s.th]}>
            <Text style={[s.thText, s.colYear]}>Year</Text>
            <Text style={[s.thText, s.colCohort]}>Cohort</Text>
            <Text style={[s.thText, s.colCandidates]}>Candidates</Text>
            <Text style={[s.thText, s.colMean]}>Mean Grade</Text>
            <Text style={[s.thText, s.colNext]}>{transition}</Text>
            <Text style={[s.thText, s.colStatus]}>Verification</Text>
            <Text style={[s.thText, s.colFile]}>Evidence</Text>
          </View>
        )}
        {rows.length ? null : <Nothing>No results yet. Send a year with the certificate or results sheet that proves it.</Nothing>}
        {shown.map((row) => (room === 'phone' ? <ResultPhone key={row.key} row={row} transition={transition} on={on} /> : <ResultLine key={row.key} row={row} on={on} room={room} />))}
      </View>
      {rows.length > SHOWN_FIRST ? (
        <Tap label={all ? 'Show fewer results' : `Show all ${rows.length} results`} onPress={() => setAll(!all)} style={s.more} hoverStyle={s.hover}>
          <Text style={s.link}>{all ? 'Show fewer results' : `Show all ${rows.length} results`}</Text>
        </Tap>
      ) : null}
    </Card>
  );
}

export function ProjectsCard({ page, on, room }: CardProps) {
  return (
    <Card style={s.card}>
      <Head icon="layers" title="CBC Project Gallery" line="Showcase CBC learner projects, innovations and community impact." room={room} right={<Button label="Add Project" icon="plus" compact block={room === 'phone'} onPress={on.addProject} />} />
      {page.projects.length ? (
        <Grid columns={room === 'phone' ? 1 : 3}>
          {page.projects.map((x, i) => (
            <View key={x.title} style={s.item}>
              <Photo source={x.photo} label={x.title} icon="bulb" tall />
              <View style={s.itemText}>
                <Text style={s.strong}>{x.title}</Text>
                <Text style={s.small}>{x.meta}</Text>
                <View style={s.itemFoot}>
                  <StatusPill status={x.status} />
                  <IconButton icon="more" label={`Options for ${x.title}`} onPress={() => on.projectMenu(i)} />
                </View>
              </View>
            </View>
          ))}
        </Grid>
      ) : (
        <Nothing>No projects yet. Add one your learners made, with a picture.</Nothing>
      )}
    </Card>
  );
}

export function ResourcesCard({ page, on, room }: CardProps) {
  return (
    <Card style={s.card}>
      <Head icon="book" title="Resources" line="Key learning and student support resources." room={room} right={<Button label="Add Resource" icon="plus" variant="secondary" compact block={room === 'phone'} onPress={on.addResource} />} />
      {page.resources.length ? null : <Nothing>No files yet. Add a PDF or ZIP families can download, such as your prospectus.</Nothing>}
      {page.resources.map((x, i) => (
        <View key={x.title} style={s.file}>
          <Icon name="doc" size={24} color={Maple.navy} />
          <View style={s.fill}>
            <Text style={s.strong}>{x.title}</Text>
            <Text style={s.small}>{x.meta}</Text>
          </View>
          <View style={s.row}>
            <IconButton icon="download" label={`Download ${x.title}`} onPress={() => on.downloadFile(x.url, x.fileName)} />
            <IconButton icon="more" label={`Options for ${x.title}`} onPress={() => on.resourceMenu(i)} />
          </View>
        </View>
      ))}
    </Card>
  );
}

export function FacilitiesCard({ page, on, room }: CardProps) {
  return (
    <Card style={s.card}>
      <Head icon="building" title="Facilities" line="Our learning, innovation and student welfare facilities." room={room} right={<Button label="Edit Facilities" icon="edit" variant="secondary" compact block={room === 'phone'} onPress={on.editFacilities} />} />
      {page.facilities.length ? (
        <Grid columns={room === 'phone' ? 2 : 3}>
          {page.facilities.map((x, i) => (
            <Tap key={x.title} label={`${x.title}, ${x.status.label}. Change it`} onPress={() => on.editFacility(i)} style={s.item} hoverStyle={s.hover}>
              <Photo source={x.photo} label={x.title} icon="building" />
              <View style={s.itemText}>
                <Text style={s.strong}>{x.title}</Text>
                <StatusPill status={x.status} />
              </View>
            </Tap>
          ))}
        </Grid>
      ) : (
        <Nothing>No facilities yet. Add the places your learners use.</Nothing>
      )}
    </Card>
  );
}

function Chips({ icon, title, items }: { icon: IconName; title: string; items: readonly Activity[] }) {
  return (
    <View style={s.group}>
      <View style={s.tight}>
        <Icon name={icon} size={22} color={Maple.navy} />
        <Text style={s.strong}>{title}</Text>
      </View>
      <View style={s.chips}>
        {items.length ? null : <Text style={s.small}>None listed yet.</Text>}
        {items.map((x) => (
          <View key={x.label} style={s.activity}>
            <Icon name={x.icon} size={18} color={Maple.navy} />
            <Text style={s.small}>{x.label}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

export function ActivitiesCard({ page, on, room }: CardProps) {
  return (
    <Card style={s.card}>
      <Head icon="trophy" title="Sports and Clubs" line="Co-curricular opportunities for talent, leadership and wellbeing." room={room} right={<Button label="Edit List" icon="edit" variant="secondary" compact block={room === 'phone'} onPress={on.editActivities} />} />
      <Chips icon="medal" title="Sports" items={page.sports} />
      <Chips icon="people" title="Clubs" items={page.clubs} />
    </Card>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1, minWidth: 0 },
  start: { alignItems: 'flex-start' },
  row: { flexDirection: 'row' },
  tight: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  hover: { backgroundColor: Maple.blueSoft },
  card: { flexGrow: 1, padding: Space.md, gap: Space.md },
  head: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  headTop: { alignItems: 'flex-start' },
  headPhone: { flexDirection: 'column', alignItems: 'stretch' },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.sm },
  title: { ...TypeScale.sectionTitle, color: Maple.navy },
  line: { ...TypeScale.meta, color: Maple.body },
  small: { ...TypeScale.meta, color: Maple.body },
  counter: { flexShrink: 0 },
  strong: { ...TypeScale.button, color: Maple.navy },
  cell: { ...TypeScale.bodySecondary, color: Maple.navy },
  link: { ...TypeScale.button, color: Maple.blue },
  good: { ...TypeScale.meta, color: Maple.successText },
  warn: { ...TypeScale.meta, color: Maple.warningText },
  bad: { ...TypeScale.meta, color: Maple.errorText },
  none: { padding: Space.md },
  grid: { gap: Space.sm },
  gridRow: { flexDirection: 'row', gap: Space.sm },
  photo: { height: 76, backgroundColor: Maple.blueSoft, alignItems: 'center', justifyContent: 'center' },
  photoTall: { height: 104 },
  words: { flexDirection: 'row', gap: Space.lg, padding: Space.md },
  wordsPhone: { flexDirection: 'column' },
  cover: { borderRadius: Radii.card, overflow: 'hidden', backgroundColor: Maple.blueSoft, alignItems: 'center', justifyContent: 'center' },
  coverDesk: { flex: 0.85, minWidth: 0 },
  coverPhone: { height: 200 },
  coverBar: { position: 'absolute', left: Space.sm, right: Space.sm, bottom: Space.sm, flexDirection: 'row', justifyContent: 'space-between' },
  coverButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Space.xs, minWidth: 44, minHeight: 44, paddingHorizontal: Space.sm, borderRadius: Radii.control, backgroundColor: Overlay.tint0B1424A75 },
  coverButtonOn: { backgroundColor: Maple.navy },
  coverText: { ...TypeScale.button, color: Maple.white },
  form: { gap: Space.sm },
  formDesk: { flex: 1, minWidth: 0 },
  under: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: Space.sm },
  saved: { flex: 1, minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  tile: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: Space.md, padding: Space.md, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.card },
  tileTight: { gap: Space.sm, padding: Space.sm },
  figure: { ...TypeScale.sectionTitle, color: Maple.navy },
  figureSmall: { ...TypeScale.cardTitle, color: Maple.navy },
  table: { borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.card, overflow: 'hidden' },
  tr: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs, minHeight: 48, paddingHorizontal: Space.xs, paddingVertical: Space.xxs },
  trLine: { borderTopWidth: 1, borderTopColor: Maple.border },
  th: { backgroundColor: Maple.canvas },
  thText: { ...TypeScale.label, color: Maple.navy },
  noteLine: { paddingHorizontal: Space.xs, paddingBottom: Space.xs },
  colYear: { flex: 0.4, minWidth: 0 },
  colCohort: { flex: 0.62, minWidth: 0 },
  colCandidates: { flex: 0.74, minWidth: 0 },
  colMean: { flex: 0.62, minWidth: 0 },
  colNext: { flex: 0.72, minWidth: 0 },
  colStatus: { flex: 0.86, minWidth: 0 },
  colFile: { flex: 1.3, minWidth: 0 },
  resultPhone: { gap: Space.xxs, padding: Space.sm, borderTopWidth: 1, borderTopColor: Maple.border },
  chip: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: Space.xs, minHeight: 36, maxWidth: '100%', paddingHorizontal: Space.xs, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.control },
  more: { alignSelf: 'flex-start', minHeight: 32, justifyContent: 'center' },
  item: { flex: 1, minWidth: 0, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.card, overflow: 'hidden' },
  itemText: { flexGrow: 1, gap: Space.xxs, padding: Space.xs },
  itemFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 'auto' },
  file: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingVertical: Space.xs, paddingLeft: Space.md, paddingRight: Space.xs, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.card },
  group: { gap: Space.sm, padding: Space.sm, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.card, backgroundColor: Maple.canvas },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  activity: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, minHeight: 36, paddingHorizontal: Space.sm, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.control, backgroundColor: Maple.surface },
});
