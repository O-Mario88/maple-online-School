/**
 * My applications (Edwin's School Connect mockup 11, approved 19 Dec 2026): the Exam registration and Admission tabs,
 * the application list with its filter and order, and the opened application with its status, the school's message, its
 * documents, the deadlines and the next step. The design build draws the sample; the real page passes the learner's
 * applications and the controls' actions (LiveMyApplications).
 */
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, ErrorText, Tap, usePageTitle } from '@/components/ui';
import { Sheet, SheetButton } from '@/components/ui/Sheet';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { L, LightFrame } from '@/features/learner/frame/LightFrame';
import { PAGE_TITLE } from '@/lib/fonts/type';
import type { IconName } from '@/lib/icons';

import type { ApplyStep } from '../exams/apply/applySteps';
import type { DocumentThumbs } from '../exams/apply/documentFiles';
import type { DocumentRow } from '../exams/apply/documentsStep';
import { Preview } from '../exams/apply/DocumentsStepViews';
import { type AdmissionRow, ALL_STATUSES, type ExamDetail, type ExamRow, listed, type MyApplicationsData, type SortOrder, statusesOf, type StatusStep } from './myApplications';

export type ApplicationsTab = 'exam' | 'admission';

/** What the real page does when a control is pressed; the design build leaves them out. */
export interface MyApplicationsLive {
  onHome?: () => void;
  /** An exam application was opened, so its timeline can be read. */
  onOpen?: (id: number | null) => void;
  onReplace?: (app: number, row: DocumentRow) => Promise<void> | void;
  onOpenFile?: (app: number, row: DocumentRow) => Promise<void> | void;
  /** Each answers whether it went through, so its sheet stays open to say why it didn't. */
  onResubmit?: (app: number) => Promise<boolean>;
  onWithdraw?: (app: number) => Promise<boolean>;
  /** Opens the application's own pages at a step. */
  onApplication?: (app: number, step: ApplyStep) => void;
  /** Books the visit in person, and shows its pass once booked. */
  onVisit?: (app: number) => void;
  onPass?: (app: number) => void;
  onConfirmation?: (app: number) => void;
  onAdmission?: (school: number) => void;
  /** Where a learner with no applications starts one. */
  onStart?: (tab: ApplicationsTab) => void;
  /** The document whose file is on its way. */
  sending?: string;
  resubmitting?: boolean;
  withdrawing?: boolean;
  error?: string;
}

interface Props {
  page: MyApplicationsData;
  thumbs: DocumentThumbs;
  /** The exam application that starts open. */
  opened?: number | null;
  /** The tab the page opens on, where a link names one. */
  startTab?: ApplicationsTab;
  live?: MyApplicationsLive;
}

const TABS: readonly { key: ApplicationsTab; label: string; icon: IconName }[] = [
  { key: 'exam', label: 'Exam registration', icon: 'calendar' },
  { key: 'admission', label: 'Admission', icon: 'cap' },
];
const ORDER: readonly { value: SortOrder; label: string }[] = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
];
const DECLARATION = 'I confirm that the information in this application is true and correct to the best of my knowledge.';

function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly { value: T; label: string }[]; onChange: (v: T) => void }) {
  const [open, setOpen] = useState(false);
  const shown = options.find((o) => o.value === value)?.label ?? value;
  return (
    <View style={s.choice}>
      <Text style={s.choiceLabel}>{label}:</Text>
      <Tap label={`${label}: ${shown}`} onPress={() => setOpen(true)} style={s.select} hoverStyle={s.hover}>
        <Text style={s.selectText} numberOfLines={1}>
          {shown}
        </Text>
        <Icon name="chevronDown" size={18} color={L.ink} />
      </Tap>
      <Sheet visible={open} title={label} onClose={() => setOpen(false)}>
        {options.map((o) => (
          <Tap
            key={o.value}
            role="radio"
            checked={o.value === value}
            label={o.label}
            style={[s.option, o.value === value && s.optionOn]}
            hoverStyle={s.hover}
            onPress={() => {
              setOpen(false);
              onChange(o.value);
            }}>
            <Text style={s.td}>{o.label}</Text>
            {o.value === value ? <Icon name="check" size={18} color={Maple.blue} /> : null}
          </Tap>
        ))}
      </Sheet>
    </View>
  );
}

function StatusPill({ status, closed }: { status: string; closed: boolean }) {
  return (
    <View style={[s.pill, closed && s.pillClosed]}>
      <View style={[s.pillDot, closed && s.pillDotClosed]}>
        <Icon name={closed ? 'minus' : 'tick'} size={11} color={Maple.white} />
      </View>
      <Text style={[s.pillText, closed && s.pillTextClosed]}>{status}</Text>
    </View>
  );
}

function StepDot({ state }: { state: StatusStep['state'] }) {
  if (state === 'done') {
    return (
      <View style={[s.dot, s.dotDone]}>
        <Icon name="tick" size={14} color={Maple.white} />
      </View>
    );
  }
  return <View style={[s.dot, state === 'current' && s.dotCurrent]}>{state === 'current' ? <View style={s.dotInner} /> : null}</View>;
}

function StatusLine({ steps, phone }: { steps: StatusStep[]; phone?: boolean }) {
  return (
    <View style={phone ? s.stepsPhone : s.steps} accessibilityRole="list">
      {steps.map((step, i) => {
        const words = (
          <View style={[s.stepWords, phone && s.stepWordsPhone, step.state === 'current' && s.stepWordsOn]}>
            <Text style={[s.stepLabel, step.state === 'current' && s.green]}>{step.label}</Text>
            <Text style={s.small}>{step.at || '–'}</Text>
          </View>
        );
        const label = `${step.label}${step.state === 'current' ? ', current' : step.state === 'done' ? ', done' : ''}`;
        if (phone) {
          return (
            <View key={step.label} role="listitem" style={s.stepPhone} accessibilityLabel={label}>
              <StepDot state={step.state} />
              {words}
            </View>
          );
        }
        return (
          <View key={step.label} role="listitem" style={s.step} accessibilityLabel={label}>
            <View style={s.stepTrack}>
              <View style={[s.track, i > 0 && (step.state === 'next' ? s.trackNext : s.trackDone)]} />
              <StepDot state={step.state} />
              <View style={[s.track, i < steps.length - 1 && (steps[i + 1].state === 'next' ? s.trackNext : s.trackDone)]} />
            </View>
            {words}
          </View>
        );
      })}
    </View>
  );
}

const FILE_STATE = { correction: 'Needs correction', uploaded: 'Uploaded', verified: 'Verified', missing: 'Not uploaded' } as const;

function Files({ app, detail, thumbs, live, phone }: { app: number; detail: ExamDetail; thumbs: DocumentThumbs; live?: MyApplicationsLive; phone?: boolean }) {
  const [shown, setShown] = useState<DocumentRow | null>(null);
  const picture = shown?.file ? thumbs[shown.file.id] : undefined;
  const open = (row: DocumentRow) => (row.file && thumbs[row.file.id] ? setShown(row) : void live?.onOpenFile?.(app, row));
  if (detail.documents.length === 0) return null;
  return (
    <View>
      <View style={s.blockHead}>
        <Icon name="doc" size={22} color={L.ink} />
        <Text style={s.blockTitle}>Documents</Text>
      </View>
      <View style={s.files}>
        {phone ? null : (
          <View style={[s.fileRow, s.fileHead]}>
            <Text style={[s.th, s.fileName]}>Document</Text>
            <Text style={[s.th, s.fileFile]}>Current file</Text>
            <Text style={[s.th, s.fileState]}>Status</Text>
            <Text style={[s.th, s.fileAction]}>Action</Text>
          </View>
        )}
        {detail.documents.map((row) => {
          const bad = row.state === 'correction' || row.state === 'missing';
          return (
            <View key={row.key} style={[s.fileRow, phone && s.fileRowPhone]}>
              <View style={[s.fileLabel, !phone && s.fileName]}>
                <Icon name={row.file?.image === false ? 'doc' : 'image'} size={20} color={L.ink} />
                <Text style={[s.td, s.flex]}>{row.label}</Text>
              </View>
              <View style={phone ? undefined : s.fileFile}>
                {row.file ? (
                  <>
                    <Text style={s.small}>{row.file.name}</Text>
                    <Text style={s.small}>
                      ({row.file.size} · {row.file.uploaded.replace('Uploaded ', '')})
                    </Text>
                  </>
                ) : (
                  <Text style={s.small}>No file yet</Text>
                )}
              </View>
              <View style={phone ? undefined : s.fileState}>
                <View style={[s.pill, bad && s.pillBad]}>
                  <Icon name={bad ? 'alert' : 'tick'} size={16} color={bad ? Maple.errorText : Maple.successText} />
                  <Text style={[s.pillText, bad && s.pillTextBad]}>{FILE_STATE[row.state]}</Text>
                </View>
                {row.note ? <Text style={[s.small, s.fileNote]}>{row.note}</Text> : null}
              </View>
              <View style={[s.fileButtons, !phone && s.fileAction]}>
                {detail.editable ? (
                  <Button
                    label={row.file ? 'Replace document' : 'Upload document'}
                    icon="upload"
                    variant="secondary"
                    compact
                    busy={live?.sending === row.key}
                    busyLabel="Uploading…"
                    accessibilityHint={row.label}
                    onPress={() => live?.onReplace?.(app, row)}
                  />
                ) : row.file ? (
                  <Button label="Preview" icon="eye" variant="secondary" compact accessibilityHint={row.label} onPress={() => open(row)} />
                ) : null}
              </View>
            </View>
          );
        })}
      </View>
      {shown && picture ? <Preview row={shown} source={picture} onClose={() => setShown(null)} /> : null}
    </View>
  );
}

/** Sending it again declares, as the first time, that what it says is true. */
function ResubmitSheet({ row, live, onClose }: { row: ExamRow; live?: MyApplicationsLive; onClose: () => void }) {
  const [declared, setDeclared] = useState(false);
  return (
    <Sheet visible title={`Resubmit ${row.number}`} onClose={onClose}>
      <Tap role="checkbox" checked={declared} label={DECLARATION} onPress={() => setDeclared(!declared)} style={s.declare} hoverStyle={s.hover}>
        <View style={[s.box, declared && s.boxOn]}>{declared ? <Icon name="tick" size={18} color={Maple.white} /> : null}</View>
        <Text style={[s.td, s.flex]}>{DECLARATION}</Text>
      </Tap>
      {live?.error ? <ErrorText message={live.error} /> : null}
      <SheetButton
        label="Resubmit to the school"
        primary
        disabled={!declared}
        busy={live?.resubmitting}
        busyLabel="Sending…"
        onPress={async () => {
          if ((await live?.onResubmit?.(row.id)) !== false) onClose();
        }}
      />
      <SheetButton label="Not yet" onPress={onClose} />
    </Sheet>
  );
}

function WithdrawSheet({ row, live, onClose }: { row: ExamRow; live?: MyApplicationsLive; onClose: () => void }) {
  return (
    <Sheet visible title={`Withdraw ${row.number}?`} onClose={onClose}>
      <Text style={s.td}>
        {row.school} will stop considering this application and any visit you booked is released. This can’t be undone, but you can start a new application while registration is open.
      </Text>
      {live?.error ? <ErrorText message={live.error} /> : null}
      <SheetButton
        label="Withdraw application"
        primary
        busy={live?.withdrawing}
        busyLabel="Withdrawing…"
        onPress={async () => {
          if ((await live?.onWithdraw?.(row.id)) !== false) onClose();
        }}
      />
      <SheetButton label="Keep it" onPress={onClose} />
    </Sheet>
  );
}

function Deadlines({ detail }: { detail: ExamDetail }) {
  if (detail.deadlines.length === 0) return null;
  return (
    <View style={s.panel}>
      <View style={s.panelHead}>
        <Icon name="calendar" size={24} color={L.ink} />
        <Text style={s.panelTitle}>Deadlines</Text>
      </View>
      <View>
        {detail.deadlines.map((d) => (
          <View key={d.label} style={[s.deadline, d.on && s.deadlineOn]}>
            <Text style={[s.small, s.flex, s.navy, d.on && s.bold]}>{d.label}</Text>
            <Text style={[s.small, s.navy, d.on && s.bold]}>{d.value}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function NextStep({ row, live, onWithdraw }: { row: ExamRow; live?: MyApplicationsLive; onWithdraw: () => void }) {
  const { detail } = row;
  const [sending, setSending] = useState(false);
  const [held, setHeld] = useState(false);
  return (
    <View style={s.panel}>
      <View style={s.panelHead}>
        <Icon name="arrowRight" size={24} color={L.ink} />
        <Text style={s.panelTitle}>Next step</Text>
      </View>
      <Text style={s.td}>
        {detail.next.text}
        {detail.next.due ? <Text style={s.bold}>{detail.next.due}</Text> : null}
        {detail.next.due ? '.' : ''}
      </Text>
      {held && detail.held ? <ErrorText message={detail.held} /> : null}
      {detail.next.action === 'resubmit' ? <Button label="Resubmit" icon="upload" size="large" block onPress={() => (detail.held ? setHeld(true) : setSending(true))} /> : null}
      {detail.next.action === 'continue' ? <Button label="Continue application" icon="arrowRight" size="large" block onPress={() => live?.onApplication?.(row.id, detail.step)} /> : null}
      {detail.next.action === 'visit' ? <Button label="Book a visit" icon="calendar" size="large" block onPress={() => live?.onVisit?.(row.id)} /> : null}
      {detail.next.action === 'pass' ? <Button label="Appointment pass" icon="ticket" size="large" block onPress={() => live?.onPass?.(row.id)} /> : null}
      {detail.next.action === 'confirmation' ? <Button label="View confirmation" icon="sealCheck" size="large" block onPress={() => live?.onConfirmation?.(row.id)} /> : null}
      {detail.canWithdraw ? <Button label="Withdraw application" icon="close" variant="secondary" size="large" block onPress={onWithdraw} /> : null}
      {sending ? <ResubmitSheet row={row} live={live} onClose={() => setSending(false)} /> : null}
    </View>
  );
}

function Fact({ icon, children }: { icon: IconName; children: string }) {
  return (
    <View style={s.fact}>
      <Icon name={icon} size={18} color={L.ink} />
      <Text style={s.td}>{children}</Text>
    </View>
  );
}

function ExamOpened({ row, thumbs, live, phone, onWithdraw }: { row: ExamRow; thumbs: DocumentThumbs; live?: MyApplicationsLive; phone?: boolean; onWithdraw: () => void }) {
  const { detail } = row;
  return (
    <View style={[s.opened, phone && s.openedPhone]}>
      <View style={s.openedHead}>
        <Text style={s.openedTitle}>{row.number} — Exam registration</Text>
        <View style={[s.badge, detail.official && s.badgeOn]}>
          <Text style={[s.badgeText, detail.official && s.green]}>{detail.badge}</Text>
        </View>
      </View>
      <View style={s.facts}>
        <Fact icon="person">{row.candidate}</Fact>
        <Fact icon="school">{row.school}</Fact>
        <Fact icon="doc">{row.exam}</Fact>
        <Fact icon="calendar">{`Exam year: ${row.year}`}</Fact>
        {detail.submitted ? <Text style={s.td}>Submitted: {detail.submitted}</Text> : null}
      </View>
      <View style={[s.columns, phone && s.columnsPhone]}>
        <View style={[s.panel, !phone && s.main]}>
          <View>
            <Text style={s.panelTitle}>Application status</Text>
            <Text style={s.small}>{detail.lead}</Text>
          </View>
          <StatusLine steps={detail.steps} phone={phone} />
          {detail.message ? (
            <View style={s.message}>
              <View style={[s.messageHead, phone && s.messageHeadPhone]}>
                <Icon name="mail" size={22} color={Maple.successText} />
                <Text style={[s.panelTitle, s.flex]}>Message from the school</Text>
                <Text style={s.small}>
                  {detail.message.from} | {detail.message.at}
                </Text>
              </View>
              <Text style={s.td}>{detail.message.text}</Text>
            </View>
          ) : null}
          <Files app={row.id} detail={detail} thumbs={thumbs} live={live} phone={phone} />
          {live?.error ? <ErrorText message={live.error} /> : null}
        </View>
        <View style={phone ? s.stack : [s.stack, s.side]}>
          <Deadlines detail={detail} />
          <NextStep row={row} live={live} onWithdraw={onWithdraw} />
        </View>
      </View>
    </View>
  );
}

function AdmissionOpened({ row, live, phone }: { row: AdmissionRow; live?: MyApplicationsLive; phone?: boolean }) {
  return (
    <View style={[s.opened, phone && s.openedPhone]}>
      <Text style={s.openedTitle}>{row.number} — Admission</Text>
      <View style={s.facts}>
        <Fact icon="school">{row.school}</Fact>
        <Fact icon="calendar">{`Started: ${row.started}`}</Fact>
        {row.sent ? <Text style={s.td}>Submitted: {row.sent}</Text> : null}
      </View>
      <View style={s.panel}>
        <Text style={s.panelTitle}>Next step</Text>
        <Text style={s.td}>{row.line}</Text>
        {row.action ? (
          <View style={phone ? undefined : s.start}>
            <Button label={row.action} icon="arrowRight" block={phone} onPress={() => live?.onAdmission?.(row.schoolId)} />
          </View>
        ) : null}
      </View>
    </View>
  );
}

function RowMenu({ row, live, onWithdraw, onClose }: { row: ExamRow; live?: MyApplicationsLive; onWithdraw: () => void; onClose: () => void }) {
  const draft = row.detail.next.action === 'continue';
  return (
    <Sheet visible title={row.number} onClose={onClose}>
      <SheetButton
        label={draft ? 'Continue application' : 'Open application'}
        primary
        onPress={() => {
          onClose();
          live?.onApplication?.(row.id, draft ? row.detail.step : 'review');
        }}
      />
      {row.detail.canWithdraw ? <SheetButton label="Withdraw application" onPress={onWithdraw} /> : null}
    </Sheet>
  );
}

const EXAM_COLUMNS = ['Application No.', 'Candidate', 'School', 'Exam', 'Exam Year', 'Status', 'Updated'];
const ADMISSION_COLUMNS = ['Application No.', 'School', 'Started', 'Status', 'Updated'];

function TableHead({ columns }: { columns: readonly string[] }) {
  return (
    <View style={[s.row, s.tableHead]}>
      <View style={s.cellToggle} />
      {columns.map((c) => (
        <Text key={c} style={[s.th, CELL[c]]}>
          {c}
        </Text>
      ))}
      <View style={s.cellMore} />
    </View>
  );
}

interface ListRowProps {
  row: ExamRow | AdmissionRow;
  cells: readonly { column: string; text: string }[];
  open: boolean;
  onToggle: () => void;
  onMore?: () => void;
  phone?: boolean;
}

function ListRow({ row, cells, open, onToggle, onMore, phone }: ListRowProps) {
  return (
    <View style={[s.row, s.rowLine, open && s.rowOn]}>
      <Tap expanded={open} onPress={onToggle} style={[s.rowTap, phone && s.rowTapPhone]} hoverStyle={s.hover}>
        <View style={s.cellToggle}>
          <Icon name={open ? 'chevronDown' : 'chevronRight'} size={20} color={L.ink} />
        </View>
        {phone ? (
          <View style={s.flex}>
            <Text style={s.number}>{row.number}</Text>
            <Text style={s.td}>{row.school}</Text>
            <Text style={s.small}>
              {cells
                .filter((c) => c.column === 'Exam' || c.column === 'Exam Year')
                .map((c) => c.text)
                .concat(row.updated)
                .join(' · ')}
            </Text>
            <View style={s.phonePill}>
              <StatusPill status={row.status} closed={row.closed} />
            </View>
          </View>
        ) : (
          cells.map((c) =>
            c.column === 'Status' ? (
              <View key={c.column} style={CELL.Status}>
                <StatusPill status={row.status} closed={row.closed} />
              </View>
            ) : (
              <Text key={c.column} style={[c.column === 'Application No.' ? s.number : s.td, CELL[c.column]]}>
                {c.text}
              </Text>
            ),
          )
        )}
      </Tap>
      {onMore ? (
        <Tap label={`More for ${row.number}`} onPress={onMore} style={s.cellMore} hoverStyle={s.hover}>
          <Icon name="more" size={20} color={L.ink} />
        </Tap>
      ) : (
        <View style={s.cellMore} />
      )}
    </View>
  );
}

function Empty({ tab, live }: { tab: ApplicationsTab; live?: MyApplicationsLive }) {
  return (
    <View style={s.empty}>
      <Text style={s.td}>{tab === 'exam' ? 'You have no exam registration applications yet.' : 'You have not applied to a school yet.'}</Text>
      <Button label={tab === 'exam' ? 'Register for an exam' : 'Find a school'} variant="secondary" onPress={() => live?.onStart?.(tab)} />
    </View>
  );
}

function Body({ page, thumbs, opened = null, live, startTab, phone }: Props & { phone?: boolean }) {
  // The tab the link names, or the one that has something in it.
  const [tab, setTab] = useState<ApplicationsTab>(startTab ?? (page.exams.length === 0 && page.admissions.length > 0 ? 'admission' : 'exam'));
  const [status, setStatus] = useState(ALL_STATUSES);
  const [sort, setSort] = useState<SortOrder>('newest');
  const [open, setOpen] = useState<number | null>(opened);
  const [menu, setMenu] = useState<ExamRow | null>(null);
  const [leaving, setLeaving] = useState<ExamRow | null>(null);
  const all: readonly (ExamRow | AdmissionRow)[] = tab === 'exam' ? page.exams : page.admissions;
  const rows = listed(all, status, sort);
  const toggle = (id: number) => {
    const next = open === id ? null : id;
    setOpen(next);
    if (tab === 'exam') live?.onOpen?.(next);
  };
  const pick = (key: ApplicationsTab) => {
    setTab(key);
    setStatus(ALL_STATUSES);
    setOpen(null);
    live?.onOpen?.(null);
  };
  return (
    <>
      <View style={[s.tabs, phone && s.tabsPhone]} accessibilityRole="tablist">
        {TABS.map((t) => {
          const on = t.key === tab;
          return (
            <Tap key={t.key} role="tab" selected={on} label={t.label} onPress={() => pick(t.key)} style={[s.tab, phone && s.tabPhone, on && s.tabOn]} hoverStyle={on ? undefined : s.hover}>
              <Icon name={t.icon} size={20} color={on ? Maple.white : L.ink} />
              <Text style={[s.tabText, on && s.tabTextOn]}>{t.label}</Text>
            </Tap>
          );
        })}
      </View>
      <View style={[s.card, phone && s.cardPhone]}>
        <View style={[s.listHead, phone && s.listHeadPhone]}>
          <View style={s.listTitle}>
            <Text style={s.cardTitle}>Application list</Text>
            <View style={s.badge}>
              <Text style={s.badgeText}>{`${all.length} ${all.length === 1 ? 'application' : 'applications'}`}</Text>
            </View>
          </View>
          <Choice label="Filter" value={status} options={statusesOf(all).map((v) => ({ value: v, label: v }))} onChange={setStatus} />
          <Choice label="Sort" value={sort} options={ORDER} onChange={setSort} />
        </View>
        {phone || rows.length === 0 ? null : <TableHead columns={tab === 'exam' ? EXAM_COLUMNS : ADMISSION_COLUMNS} />}
        {rows.length === 0 ? <Empty tab={tab} live={live} /> : null}
        {rows.map((row) => {
          const isOpen = open === row.id;
          if ('detail' in row) {
            const texts = [row.number, row.candidate, row.school, row.exam, row.year, row.status, row.updated];
            return (
              <View key={row.id}>
                <ListRow row={row} cells={EXAM_COLUMNS.map((column, i) => ({ column, text: texts[i] }))} open={isOpen} onToggle={() => toggle(row.id)} onMore={() => setMenu(row)} phone={phone} />
                {isOpen ? <ExamOpened row={row} thumbs={thumbs} live={live} phone={phone} onWithdraw={() => setLeaving(row)} /> : null}
              </View>
            );
          }
          const texts = [row.number, row.school, row.started, row.status, row.updated];
          return (
            <View key={row.id}>
              <ListRow row={row} cells={ADMISSION_COLUMNS.map((column, i) => ({ column, text: texts[i] }))} open={isOpen} onToggle={() => toggle(row.id)} phone={phone} />
              {isOpen ? <AdmissionOpened row={row} live={live} phone={phone} /> : null}
            </View>
          );
        })}
      </View>
      {menu ? (
        <RowMenu
          row={menu}
          live={live}
          onClose={() => setMenu(null)}
          onWithdraw={() => {
            setLeaving(menu);
            setMenu(null);
          }}
        />
      ) : null}
      {leaving ? <WithdrawSheet row={leaving} live={live} onClose={() => setLeaving(null)} /> : null}
    </>
  );
}

function Head({ live, phone }: { live?: MyApplicationsLive; phone?: boolean }) {
  const titleType = usePageTitle();
  return (
    <View>
      <View style={s.crumbs}>
        <Icon name="home" size={18} color={L.muted} />
        {live?.onHome ? (
          <Tap label="Home" onPress={live.onHome} hoverStyle={s.hover}>
            <Text style={s.crumb}>Home</Text>
          </Tap>
        ) : (
          <Text style={s.crumb}>Home</Text>
        )}
        <Icon name="chevronRight" size={16} color={L.muted} />
        <Text style={s.crumb}>My applications</Text>
      </View>
      <Text style={[s.title, phone && s.titlePhone, titleType]} {...PAGE_TITLE}>
        My applications
      </Text>
      <Text style={s.lead}>Track and manage your exam registration and admission applications.</Text>
    </View>
  );
}

/** Wide screens: the reference, in the light learner frame. */
export function MyApplicationsDesk(props: Props) {
  return (
    <LightFrame>
      <Head live={props.live} />
      <Body {...props} />
    </LightFrame>
  );
}

/** Phones: the same page, stacked. */
export function MyApplicationsPhone(props: Props) {
  return (
    <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" style={s.phoneRoot} contentContainerStyle={s.phone}>
      <Head live={props.live} phone />
      <Body {...props} phone />
    </ScrollView>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  navy: { color: L.navy },
  green: { color: Maple.successText },
  bold: { fontWeight: '700' },
  hover: { backgroundColor: Maple.blueSoft },
  stack: { gap: Space.md },
  start: { alignItems: 'flex-start' },
  phoneRoot: { flex: 1, backgroundColor: L.canvas },
  phone: { padding: Space.md, gap: Space.md },
  crumbs: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, marginBottom: Space.sm },
  crumb: { ...TypeScale.label, color: L.body },
  title: { ...TypeScale.displayTitle, color: L.navy },
  titlePhone: { ...TypeScale.pageTitle },
  lead: { ...TypeScale.lead, color: L.body },
  small: { ...TypeScale.meta, color: L.body },
  td: { ...TypeScale.body, color: L.navy },
  th: { ...TypeScale.label, color: L.body },
  tabs: { flexDirection: 'row', alignSelf: 'flex-start', maxWidth: '100%', marginTop: Space.lg, marginBottom: Space.sm, borderWidth: 1, borderColor: Maple.borderStrong, borderRadius: Radii.control, backgroundColor: L.white, overflow: 'hidden' },
  tabsPhone: { alignSelf: 'stretch', marginTop: 0, marginBottom: 0 },
  tab: { flexShrink: 1, minHeight: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Space.sm, paddingHorizontal: Space.xl },
  tabPhone: { flexGrow: 1, paddingHorizontal: Space.sm },
  tabOn: { backgroundColor: Maple.blue },
  tabText: { ...TypeScale.body, flexShrink: 1, fontWeight: '600', color: L.navy },
  tabTextOn: { color: Maple.white },
  card: { backgroundColor: L.white, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.panel, padding: Space.sm, marginBottom: Space.lg },
  cardPhone: { marginBottom: 0 },
  cardTitle: { ...TypeScale.sectionTitle, color: L.navy },
  listHead: { flexDirection: 'row', alignItems: 'center', gap: Space.lg, padding: Space.sm, zIndex: 1 },
  listHeadPhone: { flexDirection: 'column', alignItems: 'stretch', gap: Space.sm },
  listTitle: { flexGrow: 1, flexDirection: 'row', alignItems: 'center', gap: Space.md },
  badge: { backgroundColor: Maple.blueSelected, borderRadius: Radii.pill, paddingHorizontal: Space.sm, paddingVertical: Space.xxs },
  badgeOn: { backgroundColor: Maple.successSoft },
  badgeText: { ...TypeScale.meta, fontWeight: '600', color: L.navy },
  choice: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  choiceLabel: { ...TypeScale.label, color: L.navy, minWidth: 40 },
  select: { height: 40, width: 190, flexGrow: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Space.sm, borderWidth: 1, borderColor: Maple.borderStrong, borderRadius: Radii.control, paddingHorizontal: Space.md, backgroundColor: L.white },
  selectText: { ...TypeScale.label, color: L.navy, flex: 1 },
  option: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Space.md, borderRadius: Radii.control },
  optionOn: { backgroundColor: Maple.blueSelected },
  tableHead: { backgroundColor: Maple.canvas, borderTopLeftRadius: Radii.control, borderTopRightRadius: Radii.control, minHeight: 40 },
  row: { flexDirection: 'row', alignItems: 'center' },
  rowLine: { borderTopWidth: 1, borderTopColor: Maple.border },
  rowOn: { backgroundColor: Maple.blueSelected },
  rowTap: { flex: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center' },
  rowTapPhone: { alignItems: 'flex-start', paddingVertical: Space.sm },
  phonePill: { marginTop: Space.xs },
  cellToggle: { width: 48, alignItems: 'center' },
  cellMore: { width: 48, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.control },
  cellNumber: { flex: 13 },
  cellWide: { flex: 19 },
  cellNarrow: { flex: 10 },
  cellStatus: { flex: 19 },
  number: { ...TypeScale.body, fontWeight: '700', color: L.navy },
  pill: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: Space.xs, backgroundColor: Maple.successSoft, borderRadius: Radii.control, paddingHorizontal: Space.sm, paddingVertical: Space.xxs },
  pillClosed: { backgroundColor: Maple.border },
  pillBad: { backgroundColor: Maple.errorSoft },
  pillDot: { width: 18, height: 18, borderRadius: Radii.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: Maple.successText },
  pillDotClosed: { backgroundColor: Maple.secondary },
  pillText: { ...TypeScale.meta, fontWeight: '600', color: Maple.successText },
  pillTextClosed: { color: Maple.secondary },
  pillTextBad: { color: Maple.errorText },
  opened: { padding: Space.md, gap: Space.md, borderWidth: 1, borderTopWidth: 0, borderColor: Maple.border, borderBottomLeftRadius: Radii.panel, borderBottomRightRadius: Radii.panel, marginBottom: Space.sm },
  openedPhone: { paddingHorizontal: Space.sm },
  openedHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Space.md },
  openedTitle: { ...TypeScale.sectionTitle, color: L.navy },
  facts: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: Space.xl, rowGap: Space.xs },
  fact: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.md },
  columnsPhone: { flexDirection: 'column', alignItems: 'stretch' },
  main: { flex: 21, minWidth: 0 },
  side: { flex: 10, minWidth: 0 },
  panel: { gap: Space.md, padding: Space.md, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.panel, backgroundColor: L.white },
  panelHead: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  panelTitle: { ...TypeScale.lead, fontWeight: '700', color: L.navy },
  steps: { flexDirection: 'row', alignItems: 'flex-start' },
  stepsPhone: { gap: Space.sm },
  step: { flex: 1, alignItems: 'center', gap: Space.xs },
  stepPhone: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  stepTrack: { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center' },
  track: { flex: 1, height: 2 },
  trackDone: { backgroundColor: Maple.successText },
  trackNext: { backgroundColor: Maple.borderStrong },
  dot: { width: 24, height: 24, borderRadius: Radii.pill, borderWidth: 2, borderColor: Maple.borderStrong, backgroundColor: L.white, alignItems: 'center', justifyContent: 'center' },
  dotDone: { borderColor: Maple.successText, backgroundColor: Maple.successText },
  dotCurrent: { borderColor: Maple.successText },
  dotInner: { width: 12, height: 12, borderRadius: Radii.pill, backgroundColor: Maple.successText },
  stepWords: { alignItems: 'center', paddingHorizontal: Space.sm, paddingVertical: Space.xxs, borderRadius: Radii.control },
  stepWordsPhone: { flex: 1, alignItems: 'flex-start' },
  stepWordsOn: { backgroundColor: Maple.successSoft },
  stepLabel: { ...TypeScale.label, fontWeight: '700', color: L.navy, textAlign: 'center' },
  message: { gap: Space.sm, padding: Space.md, borderWidth: 1, borderColor: Maple.successText, borderRadius: Radii.card, backgroundColor: Maple.successSoft },
  messageHead: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  messageHeadPhone: { flexWrap: 'wrap' },
  blockHead: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, marginBottom: Space.sm },
  blockTitle: { ...TypeScale.lead, fontWeight: '700', color: L.navy },
  files: { borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.control, overflow: 'hidden' },
  fileHead: { backgroundColor: Maple.canvas, borderTopWidth: 0, paddingVertical: Space.xs },
  fileRow: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingHorizontal: Space.md, paddingVertical: Space.sm, borderTopWidth: 1, borderTopColor: Maple.border },
  fileRowPhone: { flexDirection: 'column', alignItems: 'stretch', gap: Space.xs },
  fileLabel: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  fileName: { flex: 10, minWidth: 0 },
  fileFile: { flex: 11, minWidth: 0 },
  fileState: { flex: 9, minWidth: 0 },
  fileAction: { flex: 9, minWidth: 0 },
  fileNote: { marginTop: Space.xxs },
  fileButtons: { alignItems: 'flex-start' },
  deadline: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 40, paddingHorizontal: Space.sm, borderBottomWidth: 1, borderBottomColor: Maple.border },
  deadlineOn: { backgroundColor: Maple.successSoft },
  declare: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.md, padding: Space.sm, borderRadius: Radii.control },
  box: { width: 26, height: 26, borderWidth: 1.5, borderColor: Maple.borderStrong, borderRadius: Radii.control, alignItems: 'center', justifyContent: 'center', backgroundColor: L.white },
  boxOn: { backgroundColor: Maple.blue, borderColor: Maple.blue },
  empty: { alignItems: 'center', gap: Space.md, padding: Space.huge },
});

const CELL: Record<string, object> = {
  'Application No.': s.cellNumber,
  Candidate: s.cellWide,
  School: s.cellWide,
  Exam: s.cellNarrow,
  'Exam Year': s.cellNarrow,
  Status: s.cellStatus,
  Started: s.cellWide,
  Updated: s.cellWide,
};
