/**
 * Step 4 of the exam application, Documents (Edwin's School Connect mockup 09, approved 19 Dec 2026): the drop zone and
 * each document the sitting asks for with the file sent for it, then the Document checklist, Guardian approval, Save as
 * draft and Save and continue beside them. The design build draws the sample; the real page passes the learner's
 * application and the controls' actions (LiveDocuments).
 */
import { createElement, type ReactNode, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image, type Picture } from '@/components/picture';
import { Button, ErrorText, Tap } from '@/components/ui';
import { Sheet } from '@/components/ui/Sheet';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { L } from '@/features/learner/frame/LightFrame';
import type { IconName } from '@/lib/icons';
import type { LocalFile } from '@/lib/network/feedback-media';

import { ApplyDesk, ApplyPhone } from './ApplyFrame';
import type { ApplyStep } from './applySteps';
import type { DocumentThumbs } from './documentFiles';
import { type DocumentRow, type DocumentsStepData, type DocumentState, fileProblem, type GuardianApproval, onlyMissing } from './documentsStep';

/** What the real page does when a control is pressed; the design build leaves them out. */
export interface DocumentsStepLive {
  /** Opens the device's files; for one document, only one can be chosen. */
  onPick?: (many: boolean) => Promise<LocalFile[]>;
  /** Sends a file for a document; a newer file replaces the one before. */
  onSend?: (key: string, file: LocalFile) => Promise<void> | void;
  /** Opens a file that isn't a picture. */
  onOpenFile?: (row: DocumentRow) => Promise<void> | void;
  onAskConsent?: () => Promise<void> | void;
  onSaveDraft?: () => void;
  onContinue?: () => Promise<void> | void;
  onStep?: (step: ApplyStep) => void;
  /** The furthest step the draft has reached, so the stepper opens the ones before it. */
  reached?: ApplyStep;
  onExams?: () => void;
  /** The document whose file is on its way. */
  sending?: string;
  continuing?: boolean;
  asking?: boolean;
  error?: string;
}

interface Props {
  page: DocumentsStepData;
  /** Each picture sent, by the document's number. */
  thumbs: DocumentThumbs;
  live?: DocumentsStepLive;
}

const TITLE = 'Exam Application · Documents';
const LEAD = 'Upload the required documents for your exam application. All files are securely stored, and your exam centre verifies them.';
const PILL: Record<Exclude<DocumentState, 'missing'>, string> = { uploaded: 'Uploaded', verified: 'Verified', correction: 'Correction requested' };
const isWeb = Platform.OS === 'web';

function StateDot({ state, size = 26 }: { state: DocumentState; size?: number }) {
  const icon: IconName = state === 'correction' ? 'alert' : state === 'missing' ? 'minus' : 'tick';
  return (
    <View style={[s.dot, { width: size, height: size }, state === 'correction' && s.dotWarn, state === 'missing' && s.dotNone]}>
      <Icon name={icon} size={size * 0.6} color={state === 'missing' ? L.muted : Maple.white} />
    </View>
  );
}

function CardHead({ icon, title, lead }: { icon: IconName; title: string; lead: string }) {
  return (
    <View style={s.cardHead}>
      <Icon name={icon} size={30} color={L.ink} />
      <View style={s.flex}>
        <Text style={s.cardTitle}>{title}</Text>
        <Text style={s.body}>{lead}</Text>
      </View>
    </View>
  );
}

function toLocalFile(f: File): LocalFile {
  return { uri: '', name: f.name, type: f.type, size: f.size, file: f };
}

function DropZone({ onBrowse, onFiles, phone }: { onBrowse: () => void; onFiles: (files: LocalFile[]) => void; phone?: boolean }) {
  const [over, setOver] = useState(false);
  const zone = (
    <Tap label="Choose files to upload" onPress={onBrowse} style={[s.drop, over && s.dropOver]} hoverStyle={s.dropOver}>
      <Icon name="cloudUpload" size={phone ? 40 : 52} color={L.ink} />
      <Text style={s.dropText}>
        {isWeb && !phone ? 'Drag and drop files here, or ' : 'Choose your files: '}
        <Text style={s.dropLink}>{isWeb && !phone ? 'click to browse' : 'tap to browse'}</Text>
      </Text>
      <Text style={s.dropHint}>PDF, JPG or PNG · up to 10 MB per file · Multiple files allowed</Text>
    </Tap>
  );
  if (!isWeb) return zone;
  return createElement(
    'div',
    {
      onDragOver: (e: DragEvent) => {
        e.preventDefault();
        setOver(true);
      },
      onDragLeave: () => setOver(false),
      onDrop: (e: DragEvent) => {
        e.preventDefault();
        setOver(false);
        onFiles(Array.from(e.dataTransfer?.files ?? []).map(toLocalFile));
      },
    },
    zone,
  );
}

function Thumb({ row, thumbs }: { row: DocumentRow; thumbs: DocumentThumbs }) {
  const source = row.file ? thumbs[row.file.id] : undefined;
  if (source) return <Image source={source} style={s.thumb} contentFit="contain" decorative />;
  return (
    <View style={[s.thumb, s.thumbNone]}>
      <Icon name={row.file ? 'doc' : 'upload'} size={26} color={L.muted} />
    </View>
  );
}

function Pill({ state }: { state: Exclude<DocumentState, 'missing'> }) {
  const warn = state === 'correction';
  return (
    <View style={[s.pill, warn && s.pillWarn]}>
      <StateDot state={state} size={22} />
      <Text style={[s.pillText, warn && s.pillTextWarn]}>{PILL[state]}</Text>
    </View>
  );
}

interface RowProps {
  row: DocumentRow;
  thumbs: DocumentThumbs;
  editable: boolean;
  sending: boolean;
  onPreview: () => void;
  onReplace: () => void;
  first: boolean;
  phone?: boolean;
}

function FileRow({ row, thumbs, editable, sending, onPreview, onReplace, first, phone }: RowProps) {
  const back = row.state === 'correction';
  return (
    <View style={[s.row, !first && s.rowLine, phone && s.rowPhone]}>
      <View style={[s.rowMain, phone && s.rowMainPhone]}>
        <Thumb row={row} thumbs={thumbs} />
        <View style={s.flex}>
          <Text style={s.rowTitle}>{row.label}</Text>
          {row.file ? (
            <>
              <Text style={s.small}>
                {row.file.name} • {row.file.size}
              </Text>
              <Text style={s.small}>{row.file.uploaded}</Text>
            </>
          ) : (
            <Text style={s.small}>{row.status}</Text>
          )}
        </View>
      </View>
      <View style={phone ? undefined : s.rowState}>
        {row.state === 'missing' ? null : <Pill state={row.state} />}
        {back && row.note ? <Text style={[s.small, s.rowNote]}>{row.note}</Text> : null}
      </View>
      <View style={[s.rowActions, phone && s.rowActionsPhone, back && !phone && s.rowActionsBack]}>
        {row.file ? <Button label="Preview" icon="eye" variant="secondary" compact onPress={onPreview} accessibilityHint={row.label} /> : null}
        {editable ? (
          <Button
            label={back ? 'Replace File' : row.file ? 'Replace' : 'Upload'}
            icon={row.file ? 'sync' : 'upload'}
            variant={back ? 'primary' : 'secondary'}
            compact
            busy={sending}
            busyLabel="Uploading…"
            onPress={onReplace}
            accessibilityHint={row.label}
          />
        ) : null}
      </View>
    </View>
  );
}

function Checklist({ page, onOpen }: { page: DocumentsStepData; onOpen: (row: DocumentRow) => void }) {
  return (
    <View style={[s.card, s.cardPad]}>
      <CardHead icon="clipboard" title="Document Checklist" lead="Upload and verify all required documents." />
      {page.rows.map((row) => (
        <Tap key={row.key} label={`${row.label}: ${row.status}`} disabled={!row.file && !page.editable} onPress={() => onOpen(row)} style={s.check} hoverStyle={s.hover}>
          <StateDot state={row.state} />
          <View style={s.flex}>
            <Text style={s.checkTitle}>{row.label}</Text>
            <Text style={[s.small, row.state === 'correction' && s.warnText]}>{row.status}</Text>
          </View>
          <Icon name="chevronRight" size={20} color={L.ink} />
        </Tap>
      ))}
    </View>
  );
}

function Guardian({ guardian: g, live }: { guardian: GuardianApproval; live?: DocumentsStepLive }) {
  return (
    <View style={[s.card, s.cardPad]}>
      <CardHead icon="people" title="Guardian Approval" lead="A parent or legal guardian must review and approve this application." />
      <View style={[s.approval, !g.approved && s.approvalWait]} accessibilityLiveRegion="polite">
        <StateDot state={g.approved ? 'verified' : 'correction'} size={28} />
        <View style={s.flex}>
          <Text style={s.checkTitle}>{g.title}</Text>
          {g.who ? <Text style={[s.body, s.navy]}>{g.who}</Text> : null}
          <Text style={s.body}>{g.line}</Text>
        </View>
      </View>
      {g.canAsk ? (
        <View style={s.ask}>
          <Button label="Ask my guardian" icon="send" variant="secondary" compact busy={live?.asking} busyLabel="Asking…" onPress={() => live?.onAskConsent?.()} />
        </View>
      ) : null}
    </View>
  );
}

/** Asks which document a file is, when it could be more than one. */
function WhichDocument({ file, rows, onChoose, onClose }: { file: LocalFile; rows: DocumentRow[]; onChoose: (key: string) => void; onClose: () => void }) {
  return (
    <Sheet visible title="Which document is this?" onClose={onClose}>
      <Text style={s.body}>{file.name}</Text>
      {rows.map((row) => (
        <Tap key={row.key} label={row.label} onPress={() => onChoose(row.key)} style={s.option} hoverStyle={s.hover}>
          <StateDot state={row.state} />
          <View style={s.flex}>
            <Text style={s.checkTitle}>{row.label}</Text>
            <Text style={s.small}>{row.file ? `Replaces ${row.file.name}` : row.status}</Text>
          </View>
        </Tap>
      ))}
    </Sheet>
  );
}

/** A picture the learner sent, in full. */
export function Preview({ row, source, onClose }: { row: DocumentRow; source: Picture; onClose: () => void }) {
  return (
    <Sheet visible title={row.label} onClose={onClose}>
      <Image source={source} style={s.preview} contentFit="contain" accessibilityLabel={row.label} />
      <Text style={s.small}>{row.file?.name}</Text>
    </Sheet>
  );
}

/** The files waiting to be sent, one at a time, and why any was turned away. */
function useSending(page: DocumentsStepData, live?: DocumentsStepLive) {
  const [queue, setQueue] = useState<LocalFile[]>([]);
  const [problem, setProblem] = useState('');
  const send = async (key: string, file: LocalFile) => {
    try {
      await live?.onSend?.(key, file);
    } catch {
      // The page shows why under its cards (live.error).
    }
  };
  const take = (files: LocalFile[]): LocalFile[] => {
    setProblem(files.map(fileProblem).filter(Boolean).join(' '));
    return files.filter((f) => !fileProblem(f));
  };
  const add = (files: LocalFile[]) => {
    const good = take(files);
    const only = onlyMissing(page);
    if (good.length === 1 && only) void send(only, good[0]);
    else setQueue(good);
  };
  const browse = async () => add((await live?.onPick?.(true)) ?? []);
  const replace = async (key: string) => {
    const [file] = take((await live?.onPick?.(false)) ?? []);
    if (file) await send(key, file);
  };
  const choose = async (key: string) => {
    const [file, ...rest] = queue;
    setQueue(rest);
    if (file) await send(key, file);
  };
  return { waiting: queue[0], problem, add, browse, replace, choose, clear: () => setQueue([]) };
}

function Body({ page, thumbs, live, phone }: Props & { phone?: boolean }) {
  const files = useSending(page, live);
  const [shown, setShown] = useState<DocumentRow | null>(null);
  const picture = shown?.file ? thumbs[shown.file.id] : undefined;
  const open = (row: DocumentRow) => {
    if (row.file && thumbs[row.file.id]) return setShown(row);
    if (row.file) return void live?.onOpenFile?.(row);
    return void files.replace(row.key);
  };
  const held = page.editable && page.missing.length > 0;
  const errors: ReactNode = (
    <>
      {files.problem ? <ErrorText message={files.problem} /> : null}
      {live?.error ? <ErrorText message={live.error} /> : null}
    </>
  );
  return (
    <>
      <View style={[s.columns, phone && s.columnsPhone]}>
        <View style={[s.card, s.cardPad, !phone && s.main]}>
          <View style={s.docsHead}>
            <Icon name="doc" size={32} color={L.ink} />
            <Text style={s.docsTitle}>Documents</Text>
          </View>
          <Text style={[s.body, s.docsLead]}>{LEAD}</Text>
          {page.editable ? <DropZone phone={phone} onBrowse={() => void files.browse()} onFiles={files.add} /> : null}
          {errors}
          <View style={s.list}>
            {page.rows.map((row, i) => (
              <FileRow
                key={row.key}
                row={row}
                thumbs={thumbs}
                editable={page.editable}
                sending={live?.sending === row.key}
                onPreview={() => open(row)}
                onReplace={() => void files.replace(row.key)}
                first={i === 0}
                phone={phone}
              />
            ))}
          </View>
        </View>
        <View style={phone ? s.stack : [s.side, s.stack]}>
          <Checklist page={page} onOpen={open} />
          <Guardian guardian={page.guardian} live={live} />
          {held ? <Text style={s.held}>Still to send: {page.missing.join(', ')}.</Text> : null}
          <View style={[s.actions, phone && s.actionsPhone]}>
            {page.editable ? <Button label="Save as Draft" icon="folder" variant="secondary" size="large" block={phone} onPress={() => live?.onSaveDraft?.()} /> : null}
            <View style={phone ? undefined : s.flex}>
              <Button label="Save and Continue" icon="arrowRight" size="large" block disabled={held} busy={live?.continuing} busyLabel="Saving…" onPress={() => live?.onContinue?.()} />
            </View>
          </View>
        </View>
      </View>
      {files.waiting ? <WhichDocument file={files.waiting} rows={page.rows} onChoose={(key) => void files.choose(key)} onClose={files.clear} /> : null}
      {shown && picture ? <Preview row={shown} source={picture} onClose={() => setShown(null)} /> : null}
    </>
  );
}

export function DocumentsStepDesk(props: Props) {
  const { live } = props;
  return (
    <ApplyDesk step="documents" title={TITLE} details reached={live?.reached} onStep={live?.onStep} onExams={live?.onExams}>
      <Body {...props} />
    </ApplyDesk>
  );
}

export function DocumentsStepPhone(props: Props) {
  const { live } = props;
  return (
    <ApplyPhone step="documents" title={TITLE} details reached={live?.reached} onStep={live?.onStep} onExams={live?.onExams}>
      <Body {...props} phone />
    </ApplyPhone>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  navy: { color: L.navy },
  hover: { backgroundColor: Maple.blueSoft },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.lg, marginBottom: Space.lg },
  columnsPhone: { flexDirection: 'column', alignItems: 'stretch' },
  main: { flex: 9, minWidth: 0 },
  side: { flex: 5, minWidth: 320 },
  stack: { gap: Space.lg },
  card: { backgroundColor: L.white, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.panel },
  cardPad: { padding: Space.md },
  cardHead: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.md, paddingBottom: Space.md },
  cardTitle: { ...TypeScale.sectionTitle, color: L.navy },
  body: { ...TypeScale.body, color: L.body },
  small: { ...TypeScale.meta, color: L.body },
  docsHead: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  docsTitle: { ...TypeScale.pageTitle, color: L.navy },
  docsLead: { marginTop: Space.xs, marginBottom: Space.md },
  drop: { width: '100%', alignItems: 'center', justifyContent: 'center', gap: Space.xs, minHeight: 148, padding: Space.md, borderWidth: 1.5, borderStyle: 'dashed', borderColor: Maple.borderStrong, borderRadius: Radii.panel, backgroundColor: Maple.canvas },
  dropOver: { backgroundColor: Maple.blueSelected, borderColor: Maple.blue },
  dropText: { ...TypeScale.body, color: L.navy, textAlign: 'center' },
  dropLink: { fontWeight: '700', color: Maple.blueText },
  dropHint: { ...TypeScale.meta, color: L.body, textAlign: 'center' },
  list: { marginTop: Space.md, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.panel, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: Space.md, padding: Space.md },
  rowPhone: { flexDirection: 'column', alignItems: 'stretch', gap: Space.sm },
  rowLine: { borderTopWidth: 1, borderTopColor: Maple.border },
  rowMain: { flexDirection: 'row', alignItems: 'center', gap: Space.md, flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0 },
  rowMainPhone: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto' },
  rowTitle: { ...TypeScale.body, fontWeight: '700', color: L.navy },
  rowState: { flexShrink: 1, maxWidth: 220 },
  rowNote: { marginTop: Space.xs },
  rowActions: { flexDirection: 'row', gap: Space.xs },
  rowActionsPhone: { flexWrap: 'wrap' },
  rowActionsBack: { flexDirection: 'column' },
  thumb: { width: 104, height: 72, backgroundColor: Maple.blueSoft, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border },
  thumbNone: { alignItems: 'center', justifyContent: 'center', backgroundColor: Maple.canvas },
  dot: { borderRadius: Radii.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: Maple.successText },
  dotWarn: { backgroundColor: Maple.warningText },
  dotNone: { backgroundColor: Maple.canvas, borderWidth: 1, borderColor: Maple.borderStrong },
  pill: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: Space.xs, backgroundColor: Maple.successSoft, borderRadius: Radii.control, paddingHorizontal: Space.sm, paddingVertical: Space.xxs },
  pillWarn: { backgroundColor: Maple.warningSoft },
  pillText: { ...TypeScale.label, fontWeight: '700', color: Maple.successText },
  pillTextWarn: { color: Maple.warningText },
  warnText: { color: Maple.warningText },
  check: { flexDirection: 'row', alignItems: 'center', gap: Space.md, minHeight: 60, paddingVertical: Space.sm, borderTopWidth: 1, borderTopColor: Maple.border },
  checkTitle: { ...TypeScale.body, fontWeight: '700', color: L.navy },
  approval: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.md, padding: Space.md, borderRadius: Radii.card, borderWidth: 1, borderColor: Maple.successText, backgroundColor: Maple.successSoft },
  approvalWait: { borderColor: Maple.border, backgroundColor: Maple.warningSoft },
  ask: { alignItems: 'flex-start', marginTop: Space.sm },
  held: { ...TypeScale.label, color: Maple.warningText },
  actions: { flexDirection: 'row', gap: Space.sm },
  actionsPhone: { flexDirection: 'column' },
  option: { flexDirection: 'row', alignItems: 'center', gap: Space.md, minHeight: 56, padding: Space.sm, borderRadius: Radii.control },
  preview: { width: '100%', height: 420, backgroundColor: Maple.canvas, borderRadius: Radii.control },
});
