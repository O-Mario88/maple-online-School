/**
 * Unified Zero-Collision Teacher Calendar (/teach/calendar and /teach/new-session), standardized
 * to match the learner side's smaller typography, compact card density and unified navigation.
 */
import { useCallback, useMemo, useState } from 'react';
import { Linking, Platform, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { PageScroll } from '@/components/shell/PageScroll';
import { Button, Chip, ChipRow, ErrorText, Field, Loading, Tap, Type, useShell, useStandardPage } from '@/components/ui';
import { Sheet, SheetButton } from '@/components/ui/Sheet';
import { IconSize, Maple, Radii, Space } from '@/constants/maple';
import { IconDisc, Panel, Tinted } from '@/features/learner/home/DashboardKit';
import { CardHead, StatusPill } from '@/features/teacher/home/HomeCards';
import { PAGE_TITLE } from '@/lib/fonts/type';
import { PAGE_CONTENT_MAX_WIDTH, PAGE_GUTTER, PAGE_GUTTER_PHONE, PAGE_TOP } from '@/lib/layout';
import { liveSessionOf, recordRoomOpened } from '@/lib/lessons/room';
import {
  type CalendarCategory,
  filterCalendarEvents,
  findCollision,
  formatHourLabel,
  suggestFreeSlots,
} from '@/lib/teacher-calendar';
import { toast } from '@/lib/toast';

import {
  useCreateCalendarEvent,
  useCreateTutoringSession,
  useDeleteCalendarEvent,
  useSaveCalendarSettings,
  useTeacherCalendarApi,
  useTutoringLearners,
} from './calendar-api';
import {
  addDaysISO,
  BUFFER_MINUTE_OPTIONS,
  buildStartISO,
  CALENDAR_CATEGORIES,
  calendarFromApi,
  calendarFromSample,
  type CalendarEvent,
  type CalendarSettings,
  CATEGORY_MAP,
  DAILY_HOUR_OPTIONS,
  type SampleCalendarInput,
  SESSION_MINUTE_OPTIONS,
  type TeacherCalendarData,
  TIMEZONE_OPTIONS,
} from './calendar-data';
import {
  NEW_TUTORING,
  type TutoringDraft,
  tutoringInput,
  type TutoringLearner,
  TutoringSessionFields,
  type TutoringSessionInput,
} from './TutoringSessionFields';

type ViewMode = 'Day' | 'Week' | 'Month';
type TabSection = 'Schedule' | 'Availability' | 'Meeting Links' | 'Recurring';

const VIEW_MODES: readonly ViewMode[] = ['Day', 'Week', 'Month'];
const SECTIONS: readonly TabSection[] = ['Schedule', 'Availability', 'Meeting Links', 'Recurring'];
const START_HOURS = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19] as const;
const DURATION_OPTIONS = [
  { label: '30 min', minutes: 30 },
  { label: '45 min', minutes: 45 },
  { label: '1 hour', minutes: 60 },
  { label: '1.5 hours', minutes: 90 },
] as const;

/** Opens an event's room; when it is a live lesson, Maple records that its teacher came. */
function openEventRoom(event: { id: string; meetingLink: string }) {
  if (event.meetingLink) recordRoomOpened(liveSessionOf(event.id));
  void openOrCopyLink(event.meetingLink, false);
}

async function openOrCopyLink(url: string, copyOnly: boolean) {
  if (!url) return;
  const full = /^https?:\/\//i.test(url) ? url : `https://${url}`;
  if (copyOnly && Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(full);
      toast('Link copied.');
      return;
    } catch {
      // Fallback to opening if clipboard is blocked.
    }
  }
  await Linking.openURL(full).catch(() => {});
}

interface CalendarActions {
  onStepWeek: (deltaWeeks: number) => void;
  onGoToday: () => void;
  onSaveSettings: (next: CalendarSettings) => Promise<void>;
  onCreateEvent: (input: {
    title: string;
    subtitle: string;
    category: CalendarCategory;
    dayIndex: number;
    startHour: number;
    durationMinutes: number;
    weekly: boolean;
    meetingLink: string;
    /** Set for a tutoring session: created with its seats and price, its learners invited. */
    tutoring?: TutoringSessionInput;
  }) => Promise<void>;
  onDeleteEvent: (ev: CalendarEvent) => Promise<void>;
  savingSettings: boolean;
  /** The teacher's learners, to add to a tutoring session. */
  tutoringLearners: readonly TutoringLearner[];
}

interface ViewProps {
  data: TeacherCalendarData;
  initialAdding?: boolean;
  actions: CalendarActions;
  problem?: string | null;
  onRetry?: () => void;
}

function CalendarView({ data, initialAdding = false, actions, problem, onRetry }: ViewProps) {
  const page = useStandardPage();
  const { wide } = useShell();
  const [section, setSection] = useState<TabSection>('Schedule');
  const [mode, setMode] = useState<ViewMode>(wide ? 'Week' : 'Day');
  const todayIdx = useMemo(() => Math.max(0, data.days.findIndex((d) => d.today)), [data.days]);
  const [selectedDay, setSelectedDay] = useState<number>(todayIdx);
  const [adding, setAdding] = useState(initialAdding);
  const [addWeeklyDefault, setAddWeeklyDefault] = useState(false);
  const [addDayDefault, setAddDayDefault] = useState<number>(todayIdx);
  const [openEvent, setOpenEvent] = useState<CalendarEvent | null>(null);
  const [enabledCats, setEnabledCats] = useState<Record<CalendarCategory, boolean>>({
    school: true,
    tutoring: true,
    instant: true,
    tasks: true,
    content: true,
    external: true,
  });

  const toggleCat = (k: CalendarCategory) => setEnabledCats((prev) => ({ ...prev, [k]: !prev[k] }));

  const visibleEvents = useMemo(
    () =>
      filterCalendarEvents(data.events, enabledCats).filter(
        (e) => data.settings.availableNow || !(e.category === 'instant' && e.subtitle === '(Available)'),
      ),
    [data.events, enabledCats, data.settings.availableNow],
  );

  const openAdd = (dayIdx = selectedDay, weekly = false) => {
    setAddDayDefault(dayIdx);
    setAddWeeklyDefault(weekly);
    setAdding(true);
  };

  return (
    <PageScroll style={s.bg} contentContainerStyle={wide ? s.deskWrap : s.phoneWrap}>
      <View style={wide ? s.desk : s.phone}>
        {problem ? (
          <View style={s.problemRow}>
            <ErrorText message={problem} />
            {onRetry ? <Button label="Try again" variant="secondary" size="compact" onPress={onRetry} /> : null}
          </View>
        ) : null}

        {/* Page header matching Learner / Teacher Home typography */}
        <View style={wide ? s.headerWide : s.headerPhone}>
          <View style={s.fill}>
            <Text style={[page.title, s.pageTitle]} {...PAGE_TITLE}>
              My Calendar
            </Text>
            <Type role="bodySecondary" style={s.sub}>
              Manage your classes, 1-on-1 tutoring, and Instant Help availability with zero time collisions.
            </Type>
          </View>
          <View style={s.headerActions}>
            <Button label="Today" variant="secondary" size="compact" onPress={() => { actions.onGoToday(); setSelectedDay(todayIdx); }} />
            <View style={s.weekStepper}>
              <Tap onPress={() => actions.onStepWeek(-1)} label="Previous week" style={s.stepBtn}>
                <Icon name="chevronLeft" size={IconSize.inline} color={Maple.navy} />
              </Tap>
              <Type role="label" lines={1}>
                {wide ? data.weekRangeLabel : data.monthLabel}
              </Type>
              <Tap onPress={() => actions.onStepWeek(1)} label="Next week" style={s.stepBtn}>
                <Icon name="chevronRight" size={IconSize.inline} color={Maple.navy} />
              </Tap>
            </View>
            <Button label="Add Event" icon="plus" size="compact" onPress={() => openAdd(selectedDay, false)} />
          </View>
        </View>

        {/* Sub-navigation tabs + View Mode toggle */}
        <View style={s.toolbar}>
          <ChipRow>
            {SECTIONS.map((tab) => (
              <Chip key={tab} label={tab} selected={section === tab} onPress={() => setSection(tab)} />
            ))}
          </ChipRow>
          {section === 'Schedule' ? (
            <ChipRow>
              {VIEW_MODES.map((m) => (
                <Chip key={m} label={m} selected={mode === m} onPress={() => setMode(m)} />
              ))}
            </ChipRow>
          ) : null}
        </View>

        {section === 'Schedule' ? (
          <>
            {/* Main Calendar Panel */}
            <Panel>
              <View style={s.filterBar}>
                <Type role="meta">Show:</Type>
                <ChipRow>
                  {CALENDAR_CATEGORIES.map((cat) => (
                    <Chip
                      key={cat.key}
                      label={wide ? cat.label : cat.shortLabel}
                      selected={enabledCats[cat.key]}
                      onPress={() => toggleCat(cat.key)}
                    />
                  ))}
                </ChipRow>
              </View>

              {mode === 'Week' ? (
                <WeekColumns
                  days={data.days}
                  events={visibleEvents}
                  wide={wide}
                  onPickEvent={setOpenEvent}
                  onAddOnDay={(d) => openAdd(d, false)}
                />
              ) : null}

              {mode === 'Day' ? (
                <DayTimeline
                  days={data.days}
                  selectedDay={selectedDay}
                  onSelectDay={setSelectedDay}
                  events={visibleEvents}
                  onPickEvent={setOpenEvent}
                  onAddOnDay={(d) => openAdd(d, false)}
                />
              ) : null}

              {mode === 'Month' ? (
                <MonthOverview
                  days={data.days}
                  events={visibleEvents}
                  onOpenDay={(d) => {
                    setSelectedDay(d);
                    setMode('Day');
                  }}
                />
              ) : null}
            </Panel>

            {/* Bottom two-column summary: Availability Settings + Upcoming Events */}
            <View style={wide ? s.pair : s.stack}>
              <AvailabilityCard settings={data.settings} saving={actions.savingSettings} onSave={actions.onSaveSettings} />
              <UpcomingCard items={data.upcoming} />
            </View>
          </>
        ) : null}

        {section === 'Availability' ? (
          <AvailabilityCard settings={data.settings} saving={actions.savingSettings} onSave={actions.onSaveSettings} full />
        ) : null}

        {section === 'Meeting Links' ? <MeetingLinksCard links={data.meetingLinks} /> : null}

        {section === 'Recurring' ? (
          <RecurringCard rules={data.recurringRules} onAddWeekly={() => openAdd(selectedDay, true)} />
        ) : null}
      </View>

      {adding ? (
        <AddEventSheet
          visible={adding}
          data={data}
          initialDay={addDayDefault}
          initialWeekly={addWeeklyDefault}
          onClose={() => setAdding(false)}
          onSubmit={actions.onCreateEvent}
          learners={actions.tutoringLearners}
        />
      ) : null}

      {openEvent ? (
        <EventDetailSheet
          event={openEvent}
          dayLabel={data.days[openEvent.day] ? `${data.days[openEvent.day].short}, ${data.days[openEvent.day].label}` : ''}
          onClose={() => setOpenEvent(null)}
          onDelete={async () => {
            await actions.onDeleteEvent(openEvent);
            setOpenEvent(null);
          }}
        />
      ) : null}
    </PageScroll>
  );
}

/** Seven compact day columns showing all events in time order (scrolls horizontally on narrow screens). */
function WeekColumns({
  days,
  events,
  wide,
  onPickEvent,
  onAddOnDay,
}: {
  days: readonly TeacherCalendarData['days'][number][];
  events: readonly CalendarEvent[];
  wide: boolean;
  onPickEvent: (ev: CalendarEvent) => void;
  onAddOnDay: (dayIndex: number) => void;
}) {
  const columns = (
    <View style={wide ? s.weekGridWide : s.weekGridScroll}>
      {days.map((day) => {
        const dayEvents = events.filter((e) => e.day === day.index).sort((a, b) => a.start - b.start);
        return (
          <View key={day.iso} style={[s.dayCol, wide ? s.dayColWide : s.dayColNarrow, day.today && s.dayColToday]}>
            <View style={s.dayColHead}>
              <View>
                <Tinted role="meta" color={day.today ? Maple.blue : Maple.secondary}>
                  {day.short}
                </Tinted>
                <Type role="cardTitle">{day.num}</Type>
              </View>
              <Tap onPress={() => onAddOnDay(day.index)} label={`Add event on ${day.short} ${day.label}`} style={s.miniAdd}>
                <Icon name="plus" size={IconSize.inline} color={Maple.blue} />
              </Tap>
            </View>
            {dayEvents.length === 0 ? (
              <Type role="meta" style={s.dayEmpty}>
                Free
              </Type>
            ) : (
              <View style={s.dayList}>
                {dayEvents.map((ev) => {
                  const look = CATEGORY_MAP[ev.category];
                  return (
                    <Tap
                      key={ev.id}
                      onPress={() => onPickEvent(ev)}
                      label={`${ev.title}, ${ev.phoneTime ?? ev.timeLabel}`}
                      style={[s.evCard, { backgroundColor: look.soft, borderLeftColor: look.accent }]}>
                      <Tinted role="meta" color={look.accent} lines={1}>
                        {ev.timeLabel}
                      </Tinted>
                      <Type role="label" lines={2}>
                        {ev.title}
                      </Type>
                      {ev.subtitle ? (
                        <Type role="meta" lines={1}>
                          {ev.subtitle}
                        </Type>
                      ) : null}
                    </Tap>
                  );
                })}
              </View>
            )}
          </View>
        );
      })}
    </View>
  );

  if (wide) return columns;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
      {columns}
    </ScrollView>
  );
}

/** Focused single-day timeline with day-strip picker (default on phones, optional on desktop). */
function DayTimeline({
  days,
  selectedDay,
  onSelectDay,
  events,
  onPickEvent,
  onAddOnDay,
}: {
  days: readonly TeacherCalendarData['days'][number][];
  selectedDay: number;
  onSelectDay: (idx: number) => void;
  events: readonly CalendarEvent[];
  onPickEvent: (ev: CalendarEvent) => void;
  onAddOnDay: (dayIndex: number) => void;
}) {
  const activeDay = days[selectedDay] ?? days[0];
  const dayEvents = events.filter((e) => e.day === activeDay.index).sort((a, b) => a.start - b.start);

  return (
    <View style={s.dayTimeline}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.dayStrip}>
        {days.map((d) => {
          const on = d.index === selectedDay;
          return (
            <Tap
              key={d.iso}
              onPress={() => onSelectDay(d.index)}
              label={`${d.short} ${d.label}`}
              style={[s.dayPill, on && s.dayPillOn, d.today && !on && s.dayPillToday]}>
              <Tinted role="meta" color={on ? Maple.white : Maple.secondary}>
                {d.short}
              </Tinted>
              <Tinted role="label" color={on ? Maple.white : Maple.navy}>
                {d.num}
              </Tinted>
            </Tap>
          );
        })}
      </ScrollView>

      {dayEvents.length === 0 ? (
        <View style={s.emptyBox}>
          <Type role="bodySecondary">{`No sessions scheduled for ${activeDay.short}, ${activeDay.label}.`}</Type>
          <View style={s.emptyAction}>
            <Button label="Schedule a Session" size="compact" variant="secondary" icon="plus" onPress={() => onAddOnDay(activeDay.index)} />
          </View>
        </View>
      ) : (
        <View style={s.timelineList}>
          {dayEvents.map((ev) => {
            const look = CATEGORY_MAP[ev.category];
            return (
              <Tap
                key={ev.id}
                onPress={() => onPickEvent(ev)}
                hoverStyle={s.rowHover}
                label={`${ev.title}, ${ev.phoneTime ?? ev.timeLabel}`}
                style={[s.timelineRow, { borderLeftColor: look.accent }]}>
                <IconDisc icon={ev.icon} color={look.accent} soft={look.soft} size={36} />
                <View style={s.fill}>
                  <Type role="label" lines={1}>
                    {ev.phoneTitle ?? ev.title}
                  </Type>
                  <Type role="meta" lines={1}>
                    {ev.phoneTime ?? ev.timeLabel}
                  </Type>
                </View>
                <StatusPill label={look.shortLabel} tone={ev.category === 'instant' ? 'green' : ev.category === 'tutoring' ? 'amber' : 'blue'} />
                <Icon name="chevronRight" size={IconSize.inline} color={Maple.secondary} />
              </Tap>
            );
          })}
        </View>
      )}
    </View>
  );
}

/** Compact week-in-month summary grid; tapping any day opens its Day view. */
function MonthOverview({
  days,
  events,
  onOpenDay,
}: {
  days: readonly TeacherCalendarData['days'][number][];
  events: readonly CalendarEvent[];
  onOpenDay: (idx: number) => void;
}) {
  return (
    <View style={s.monthGrid}>
      {days.map((d) => {
        const list = events.filter((e) => e.day === d.index);
        return (
          <Tap
            key={d.iso}
            onPress={() => onOpenDay(d.index)}
            hoverStyle={s.rowHover}
            label={`${d.short} ${d.label}, ${list.length} events`}
            style={[s.monthCell, d.today && s.dayColToday]}>
            <View style={s.monthCellHead}>
              <Type role="label">{`${d.short} ${d.num}`}</Type>
              {d.today ? <StatusPill label="Today" tone="blue" /> : null}
            </View>
            <Type role="meta">{list.length === 0 ? 'No events' : `${list.length} ${list.length === 1 ? 'session' : 'sessions'}`}</Type>
            {list.slice(0, 2).map((ev) => (
              <Type key={ev.id} role="meta" lines={1}>
                {`• ${ev.title}`}
              </Type>
            ))}
          </Tap>
        );
      })}
    </View>
  );
}

/** Controlled switch row on the learner type scale. */
function SwitchRow({
  label,
  detail,
  value,
  onValueChange,
}: {
  label: string;
  detail: string;
  value: boolean;
  onValueChange: (next: boolean) => void;
}) {
  return (
    <View style={s.switchRow}>
      <View style={s.fill}>
        <Type role="label">{label}</Type>
        <Type role="meta">{detail}</Type>
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        trackColor={{ false: Maple.borderStrong, true: Maple.blue }}
        thumbColor={Maple.white}
        accessibilityLabel={label}
      />
    </View>
  );
}

/** Availability & Instant Help settings persisted via PUT /api/v1/teacher/calendar/settings/. */
function AvailabilityCard({
  settings,
  saving,
  onSave,
  full = false,
}: {
  settings: CalendarSettings;
  saving: boolean;
  onSave: (next: CalendarSettings) => Promise<void>;
  full?: boolean;
}) {
  const update = (patch: Partial<CalendarSettings>) => {
    void onSave({ ...settings, ...patch });
  };
  return (
    <Panel style={full ? undefined : s.cardFill}>
      <CardHead
        title="Availability & Instant Help"
        icon="clock"
        iconColor={Maple.successText}
      />
      <SwitchRow
        label="Available for Instant Help"
        detail={
          settings.availableNow
            ? `Visible to learners for ${settings.sessionMinutes}-minute help sessions.`
            : 'Paused — learners will not see you in Instant Help right now.'
        }
        value={settings.availableNow}
        onValueChange={(v) => update({ availableNow: v })}
      />

      <View style={s.settingGroup}>
        <Type role="meta">Instant Help session length</Type>
        <ChipRow>
          {SESSION_MINUTE_OPTIONS.map((mins) => (
            <Chip
              key={mins}
              label={`${mins} min`}
              selected={settings.sessionMinutes === mins}
              onPress={() => update({ sessionMinutes: mins })}
            />
          ))}
        </ChipRow>
      </View>

      <View style={s.settingGroup}>
        <Type role="meta">Buffer between sessions</Type>
        <ChipRow>
          {BUFFER_MINUTE_OPTIONS.map((mins) => (
            <Chip
              key={mins}
              label={mins === 0 ? 'No buffer' : `${mins} min`}
              selected={settings.bufferMinutes === mins}
              onPress={() => update({ bufferMinutes: mins })}
            />
          ))}
        </ChipRow>
      </View>

      <View style={s.settingGroup}>
        <Type role="meta">Daily working hours</Type>
        <ChipRow>
          {DAILY_HOUR_OPTIONS.map((hrs) => (
            <Chip key={hrs} label={hrs} selected={settings.dailyHours === hrs} onPress={() => update({ dailyHours: hrs })} />
          ))}
        </ChipRow>
      </View>

      <View style={s.settingGroup}>
        <Type role="meta">Time zone</Type>
        <ChipRow>
          {TIMEZONE_OPTIONS.map((tz) => (
            <Chip key={tz} label={tz} selected={settings.timezone === tz} onPress={() => update({ timezone: tz })} />
          ))}
        </ChipRow>
      </View>

      {saving ? <Type role="meta">Saving settings…</Type> : null}
    </Panel>
  );
}

/** Upcoming events card on the bottom right. */
function UpcomingCard({ items }: { items: readonly TeacherCalendarData['upcoming'][number][] }) {
  return (
    <Panel style={s.cardFill}>
      <CardHead title="Upcoming Sessions" icon="calendar" iconColor={Maple.blue} />
      {items.length === 0 ? (
        <Type role="bodySecondary">No upcoming sessions left this week.</Type>
      ) : (
        <View style={s.timelineList}>
          {items.map((item, i) => {
            const look = CATEGORY_MAP[item.category];
            return (
              <Tap
                key={item.id}
                onPress={() => openEventRoom(item)}
                hoverStyle={s.rowHover}
                label={`${item.title}, ${item.when}`}
                style={[s.upRow, i > 0 && s.divider]}>
                <IconDisc icon={look.icon} color={look.accent} soft={look.soft} size={36} />
                <View style={s.fill}>
                  <Type role="label" lines={1}>
                    {item.title}
                  </Type>
                  <Type role="meta" lines={1}>
                    {item.when}
                  </Type>
                </View>
                <StatusPill label={look.shortLabel} tone={item.category === 'instant' ? 'green' : item.category === 'tutoring' ? 'amber' : 'blue'} />
              </Tap>
            );
          })}
        </View>
      )}
    </Panel>
  );
}

function MeetingLinksCard({ links }: { links: readonly TeacherCalendarData['meetingLinks'][number][] }) {
  return (
    <Panel>
      <CardHead title="Meeting Links" icon="video" iconColor={Maple.blue} />
      {links.length === 0 ? (
        <Type role="bodySecondary">Add a meeting link to any scheduled session or tutor profile to manage it here.</Type>
      ) : (
        <View style={s.timelineList}>
          {links.map((m, i) => (
            <View key={m.id} style={[s.linkRow, i > 0 && s.divider]}>
              <IconDisc icon="video" color={Maple.blue} soft={Maple.blueSoft} size={36} />
              <View style={s.fill}>
                <Type role="label" lines={1}>
                  {m.label}
                </Type>
                <Type role="meta" lines={1}>
                  {m.url}
                </Type>
              </View>
              <StatusPill label={m.active ? 'Active' : 'Paused'} tone={m.active ? 'green' : 'amber'} />
              <Button label="Copy" variant="secondary" size="compact" icon="link" onPress={() => void openOrCopyLink(m.url, true)} />
            </View>
          ))}
        </View>
      )}
    </Panel>
  );
}

function RecurringCard({
  rules,
  onAddWeekly,
}: {
  rules: readonly TeacherCalendarData['recurringRules'][number][];
  onAddWeekly: () => void;
}) {
  return (
    <Panel>
      <CardHead title="Recurring Weekly Schedule" icon="timer" iconColor={Maple.blue} linkLabel="Add Weekly" onLink={onAddWeekly} />
      {rules.length === 0 ? (
        <Type role="bodySecondary">No weekly recurring classes yet. Turn on “Repeat every week” when scheduling a session.</Type>
      ) : (
        <View style={s.timelineList}>
          {rules.map((r, i) => {
            const look = CATEGORY_MAP[r.category];
            return (
              <View key={r.id} style={[s.linkRow, i > 0 && s.divider]}>
                <IconDisc icon={look.icon} color={look.accent} soft={look.soft} size={36} />
                <View style={s.fill}>
                  <Type role="label" lines={1}>
                    {r.title}
                  </Type>
                  <Type role="meta" lines={1}>
                    {r.schedule}
                  </Type>
                </View>
                <StatusPill label={look.shortLabel} tone={r.category === 'instant' ? 'green' : 'blue'} />
              </View>
            );
          })}
        </View>
      )}
    </Panel>
  );
}

/** Event detail sheet with Open Room, Copy Link, and Delete (for teacher-owned custom events). */
function EventDetailSheet({
  event,
  dayLabel,
  onClose,
  onDelete,
}: {
  event: CalendarEvent;
  dayLabel: string;
  onClose: () => void;
  onDelete: () => Promise<void>;
}) {
  const look = CATEGORY_MAP[event.category];
  const [error, setError] = useState<string | null>(null);
  const remove = async () => {
    setError(null);
    try {
      await onDelete();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not remove this event.');
    }
  };
  return (
    <Sheet visible title={event.title} onClose={onClose}>
      <View style={s.detailMeta}>
        <StatusPill label={look.label} tone={event.category === 'instant' ? 'green' : event.category === 'tutoring' ? 'amber' : 'blue'} />
        {event.weekly ? <StatusPill label="Repeats weekly" tone="blue" /> : null}
      </View>
      <Type role="bodySecondary">{`${dayLabel} · ${event.phoneTime ?? event.timeLabel}`}</Type>
      {event.subtitle ? <Type role="meta">{event.subtitle}</Type> : null}
      {event.meetingLink ? (
        <View style={s.detailActions}>
          <Button label="Open Room" icon="send" size="compact" onPress={() => openEventRoom(event)} />
          <Button label="Copy Link" variant="secondary" icon="link" size="compact" onPress={() => void openOrCopyLink(event.meetingLink, true)} />
        </View>
      ) : null}
      {error ? <ErrorText message={error} /> : null}
      {event.editable ? (
        <SheetButton label="Remove from calendar" onPress={remove} busyLabel="Removing…" />
      ) : (
        <Type role="meta">Managed from Live Classes / Tutoring.</Type>
      )}
    </Sheet>
  );
}

/** Zero-collision Add Event / Schedule Class sheet backed by POST /api/v1/teacher/calendar/events/. */
function AddEventSheet({
  visible,
  data,
  initialDay,
  initialWeekly,
  onClose,
  onSubmit,
  learners,
}: {
  visible: boolean;
  data: TeacherCalendarData;
  initialDay: number;
  initialWeekly: boolean;
  onClose: () => void;
  onSubmit: CalendarActions['onCreateEvent'];
  learners: readonly TutoringLearner[];
}) {
  const [title, setTitle] = useState('O-Level Mathematics Revision');
  const [subtitle, setSubtitle] = useState('');
  const [category, setCategory] = useState<CalendarCategory>('school');
  const [dayIndex, setDayIndex] = useState(initialDay);
  const [startHour, setStartHour] = useState<number>(11);
  const [durationMinutes, setDurationMinutes] = useState<number>(60);
  const [weekly, setWeekly] = useState(initialWeekly);
  const [meetingLink, setMeetingLink] = useState('');
  const [tutoring, setTutoring] = useState<TutoringDraft>(NEW_TUTORING);
  const [error, setError] = useState<string | null>(null);
  const isTutoring = category === 'tutoring';

  const durationHrs = durationMinutes / 60;
  const clash = useMemo(
    () => findCollision(data.events, dayIndex, startHour, durationHrs),
    [data.events, dayIndex, startHour, durationHrs],
  );
  const suggestions = useMemo(
    () =>
      suggestFreeSlots(
        data.events,
        data.days.map((d) => `${d.short} ${d.label}`),
        dayIndex,
        durationHrs,
        3,
        data.earliestSlot,
      ),
    [data.events, data.days, dayIndex, durationHrs, data.earliestSlot],
  );

  const save = async () => {
    if (!title.trim()) {
      setError('Enter a session title first.');
      return;
    }
    if (clash) {
      setError(`Time collision with "${clash.title}". Pick one of the free slots below.`);
      return;
    }
    const session = isTutoring ? tutoringInput(tutoring) : null;
    if (session && !session.ok) {
      setError(session.error);
      return;
    }
    setError(null);
    try {
      await onSubmit({
        title: title.trim(),
        subtitle: subtitle.trim(),
        category,
        dayIndex,
        startHour,
        durationMinutes,
        weekly: weekly && !isTutoring,
        meetingLink: meetingLink.trim(),
        tutoring: session?.ok ? session.value : undefined,
      });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not schedule this event.');
    }
  };

  return (
    <Sheet visible={visible} title="Schedule a Session" onClose={onClose}>
      <Field label="Title" value={title} onChangeText={setTitle} placeholder="e.g. O-Level Mathematics Revision" />
      <Field label="Note or group (optional)" value={subtitle} onChangeText={setSubtitle} placeholder="e.g. Senior 3 · Exam prep" />

      <View style={s.settingGroup}>
        <Type role="meta">Category</Type>
        <ChipRow>
          {CALENDAR_CATEGORIES.map((c) => (
            <Chip key={c.key} label={c.shortLabel} selected={category === c.key} onPress={() => setCategory(c.key)} />
          ))}
        </ChipRow>
      </View>

      <View style={s.settingGroup}>
        <Type role="meta">Day</Type>
        <ChipRow>
          {data.days.map((d) => (
            <Chip key={d.iso} label={`${d.short} ${d.num}`} selected={dayIndex === d.index} onPress={() => setDayIndex(d.index)} />
          ))}
        </ChipRow>
      </View>

      <View style={s.settingGroup}>
        <Type role="meta">Start time</Type>
        <ChipRow>
          {START_HOURS.map((h) => (
            <Chip key={h} label={formatHourLabel(h)} selected={startHour === h} onPress={() => setStartHour(h)} />
          ))}
        </ChipRow>
      </View>

      <View style={s.settingGroup}>
        <Type role="meta">Duration</Type>
        <ChipRow>
          {DURATION_OPTIONS.map((opt) => (
            <Chip key={opt.minutes} label={opt.label} selected={durationMinutes === opt.minutes} onPress={() => setDurationMinutes(opt.minutes)} />
          ))}
        </ChipRow>
      </View>

      {isTutoring ? (
        <TutoringSessionFields value={tutoring} onChange={setTutoring} learners={learners} />
      ) : (
        <>
          <SwitchRow label="Repeat every week" detail="Shows on this day and time every week." value={weekly} onValueChange={setWeekly} />
          <Field label="Meeting link (optional)" value={meetingLink} onChangeText={setMeetingLink} placeholder="https://meet.maple.school/..." autoCapitalize="none" />
        </>
      )}

      {clash ? (
        <View style={s.clashBox}>
          <Tinted role="label" color={Maple.errorText}>{`Time collision with "${clash.title}" (${clash.timeLabel})`}</Tinted>
          {suggestions.length > 0 ? (
            <View style={s.settingGroup}>
              <Type role="meta">Tap a clash-free slot:</Type>
              <ChipRow>
                {suggestions.map((sg) => (
                  <Chip
                    key={`${sg.day}-${sg.start}`}
                    label={sg.label}
                    selected={false}
                    onPress={() => {
                      setDayIndex(sg.day);
                      setStartHour(sg.start);
                      setError(null);
                    }}
                  />
                ))}
              </ChipRow>
            </View>
          ) : null}
        </View>
      ) : null}

      {error ? <ErrorText message={error} /> : null}
      <SheetButton label="Add to Calendar" primary onPress={save} busyLabel="Scheduling…" />
    </Sheet>
  );
}

/** Design build: renders sample calendar data with local state on the exact same standardized layout. */
export function SampleTeacherCalendar({ sample, initialAdding = false }: { sample: SampleCalendarInput; initialAdding?: boolean }) {
  const initial = useMemo(() => calendarFromSample(sample), [sample]);
  const [state, setState] = useState<TeacherCalendarData>(initial);

  const actions = useMemo<CalendarActions>(
    () => ({
      savingSettings: false,
      tutoringLearners: [],
      onStepWeek: (delta) =>
        setState((prev) => ({
          ...prev,
          weekStartISO: addDaysISO(prev.weekStartISO, delta * 7),
        })),
      onGoToday: () => setState((prev) => ({ ...prev, weekStartISO: initial.weekStartISO })),
      onSaveSettings: async (next) => {
        setState((prev) => ({ ...prev, settings: next }));
      },
      onCreateEvent: async (input) => {
        const durHours = input.durationMinutes / 60;
        const created: CalendarEvent = {
          id: `local-${Date.now()}`,
          eventId: Date.now(),
          source: 'calendar',
          editable: true,
          weekly: input.weekly,
          meetingLink: input.meetingLink,
          startsAtISO: buildStartISO(state.weekStartISO, input.dayIndex, input.startHour),
          day: input.dayIndex,
          start: input.startHour,
          duration: durHours,
          timeLabel: `${formatHourLabel(input.startHour).replace(/ (AM|PM)$/, '')}–${formatHourLabel(input.startHour + durHours).replace(/ (AM|PM)$/, '')}`,
          phoneTime: `${formatHourLabel(input.startHour)} – ${formatHourLabel(input.startHour + durHours)}`,
          title: input.title,
          subtitle: input.subtitle || undefined,
          phoneTitle: input.title,
          category: input.category,
          icon: CATEGORY_MAP[input.category].icon,
        };
        setState((prev) => ({ ...prev, events: [...prev.events, created] }));
      },
      onDeleteEvent: async (ev) => {
        setState((prev) => ({ ...prev, events: prev.events.filter((x) => x.id !== ev.id) }));
      },
    }),
    [initial.weekStartISO, state.weekStartISO],
  );

  return <CalendarView data={state} initialAdding={initialAdding} actions={actions} />;
}

/** Real build: wired to GET/PUT/POST/DELETE /api/v1/teacher/calendar/. */
export function LiveTeacherCalendar({ initialAdding = false }: { initialAdding?: boolean }) {
  const [weekISO, setWeekISO] = useState<string | undefined>(undefined);
  const cal = useTeacherCalendarApi(weekISO);
  const saveSettings = useSaveCalendarSettings();
  const createEvent = useCreateCalendarEvent();
  const createSession = useCreateTutoringSession();
  const deleteEvent = useDeleteCalendarEvent();
  const learners = useTutoringLearners(true);

  const data = useMemo(() => (cal.data ? calendarFromApi(cal.data) : null), [cal.data]);

  const onStepWeek = useCallback(
    (delta: number) => {
      if (!data) return;
      setWeekISO(addDaysISO(data.weekStartISO, delta * 7));
    },
    [data],
  );

  const onGoToday = useCallback(() => setWeekISO(undefined), []);

  const onSaveSettings = useCallback(
    async (next: CalendarSettings) => {
      await saveSettings.mutateAsync({
        available_now: next.availableNow,
        timezone: next.timezone,
        session_minutes: next.sessionMinutes,
        daily_hours: next.dailyHours,
        buffer_minutes: next.bufferMinutes,
      });
      toast('Calendar settings saved.');
    },
    [saveSettings],
  );

  const onCreateEvent = useCallback(
    async (input: {
      title: string;
      subtitle: string;
      category: CalendarCategory;
      dayIndex: number;
      startHour: number;
      durationMinutes: number;
      weekly: boolean;
      meetingLink: string;
      tutoring?: TutoringSessionInput;
    }) => {
      if (!data) return;
      const startsAt = buildStartISO(data.weekStartISO, input.dayIndex, input.startHour);
      if (input.tutoring) {
        const t = input.tutoring;
        await createSession.mutateAsync({
          title: input.title,
          mode: t.mode,
          starts_at: startsAt,
          minutes: input.durationMinutes,
          seats: t.seats,
          price_minor: t.priceMinor,
          open: t.open,
          learners: t.learners,
        });
        const invited = t.learners.length === 1 ? ' 1 learner invited.' : t.learners.length > 1 ? ` ${t.learners.length} learners invited.` : '';
        toast(`Scheduled "${input.title}".${invited}`);
        return;
      }
      await createEvent.mutateAsync({
        title: input.title,
        subtitle: input.subtitle || undefined,
        category: input.category,
        starts_at: startsAt,
        duration_minutes: input.durationMinutes,
        weekly: input.weekly,
        meeting_link: input.meetingLink || undefined,
      });
      toast(`Scheduled "${input.title}".`);
    },
    [createEvent, createSession, data],
  );

  const onDeleteEvent = useCallback(
    async (ev: CalendarEvent) => {
      if (ev.eventId === null) return;
      await deleteEvent.mutateAsync(ev.eventId);
      toast(`Removed "${ev.title}".`);
    },
    [deleteEvent],
  );

  if (cal.isPending && !data) {
    return (
      <PageScroll style={s.bg} contentContainerStyle={s.loadingWrap}>
        <Loading label="Loading your calendar" />
      </PageScroll>
    );
  }

  if (cal.isError && !data) {
    return (
      <PageScroll style={s.bg} contentContainerStyle={s.loadingWrap}>
        <ErrorText message={cal.error.message} />
        <Button label="Try again" variant="secondary" size="compact" onPress={() => void cal.refetch()} />
      </PageScroll>
    );
  }

  if (!data) return null;

  return (
    <CalendarView
      data={data}
      initialAdding={initialAdding}
      actions={{
        onStepWeek,
        onGoToday,
        onSaveSettings,
        onCreateEvent,
        onDeleteEvent,
        savingSettings: saveSettings.isPending,
        tutoringLearners: learners.data ?? [],
      }}
      problem={cal.isError ? cal.error.message : null}
      onRetry={() => void cal.refetch()}
    />
  );
}

const s = StyleSheet.create({
  bg: { flex: 1, backgroundColor: Maple.canvas },
  deskWrap: { alignItems: 'center', paddingHorizontal: PAGE_GUTTER, paddingTop: PAGE_TOP, paddingBottom: Space.xl },
  phoneWrap: { paddingHorizontal: PAGE_GUTTER_PHONE, paddingTop: Space.md, paddingBottom: 110 },
  loadingWrap: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: Space.sm, padding: Space.xl },
  desk: { width: '100%', maxWidth: PAGE_CONTENT_MAX_WIDTH, gap: Space.md },
  phone: { width: '100%', gap: Space.sm },
  fill: { flex: 1, minWidth: 0 },
  cardFill: { flex: 1, minWidth: 300 },
  problemRow: { gap: Space.xs },
  headerWide: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Space.md },
  headerPhone: { gap: Space.sm },
  pageTitle: { color: Maple.navy, fontWeight: '800' },
  sub: { marginTop: Space.xxs },
  headerActions: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Space.xs },
  weekStepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    paddingHorizontal: Space.sm,
    paddingVertical: Space.xxs,
    borderRadius: Radii.control,
    backgroundColor: Maple.surface,
    borderWidth: 1,
    borderColor: Maple.border,
  },
  stepBtn: { padding: Space.xxs, borderRadius: Radii.control },
  toolbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: Space.sm },
  filterBar: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Space.xs },
  weekGridWide: { flexDirection: 'row', gap: Space.xs, alignItems: 'stretch' },
  weekGridScroll: { flexDirection: 'row', gap: Space.xs },
  dayCol: {
    gap: Space.xs,
    padding: Space.sm,
    borderRadius: Radii.card,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.subtle,
  },
  dayColWide: { flex: 1, minWidth: 0 },
  dayColNarrow: { width: 176 },
  dayColToday: { borderColor: Maple.blue, backgroundColor: Maple.blueSoft },
  dayColHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  miniAdd: { padding: Space.xxs, borderRadius: Radii.control },
  dayEmpty: { paddingVertical: Space.sm },
  dayList: { gap: Space.xs },
  evCard: {
    gap: 2,
    padding: Space.xs,
    borderRadius: Radii.control,
    borderLeftWidth: 3,
  },
  dayTimeline: { gap: Space.sm },
  dayStrip: { gap: Space.xs },
  dayPill: {
    minWidth: 52,
    alignItems: 'center',
    gap: 2,
    paddingVertical: Space.xs,
    paddingHorizontal: Space.sm,
    borderRadius: Radii.card,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.subtle,
  },
  dayPillOn: { backgroundColor: Maple.blue, borderColor: Maple.blue },
  dayPillToday: { borderColor: Maple.blue, backgroundColor: Maple.blueSoft },
  timelineList: { gap: Space.xs },
  timelineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    padding: Space.sm,
    borderRadius: Radii.card,
    borderWidth: 1,
    borderColor: Maple.border,
    borderLeftWidth: 3,
    backgroundColor: Maple.subtle,
  },
  monthGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  monthCell: {
    flex: 1,
    minWidth: 150,
    gap: Space.xxs,
    padding: Space.sm,
    borderRadius: Radii.card,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.subtle,
  },
  monthCellHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Space.xs },
  pair: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'stretch', gap: Space.md },
  stack: { gap: Space.sm },
  settingGroup: { gap: Space.xs },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  upRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    paddingVertical: Space.xs,
    paddingHorizontal: Space.xs,
    borderRadius: Radii.control,
  },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Space.sm,
    paddingVertical: Space.xs,
  },
  divider: { borderTopWidth: 1, borderTopColor: Maple.border },
  rowHover: { backgroundColor: Maple.blueSoft },
  emptyBox: { gap: Space.sm },
  emptyAction: { alignSelf: 'flex-start' },
  detailMeta: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  detailActions: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  clashBox: {
    gap: Space.xs,
    padding: Space.sm,
    borderRadius: Radii.card,
    backgroundColor: Maple.errorSoft,
    borderWidth: 1,
    borderColor: Maple.error,
  },
});
