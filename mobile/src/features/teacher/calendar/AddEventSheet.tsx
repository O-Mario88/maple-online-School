/**
 * The calendar's Schedule a Session form. A live class is planned for one of the teacher's classes, whose learners are
 * told; tutoring has its seats and price; anything else is the teacher's own entry.
 */
import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Chip, ChipRow, ErrorText, Field, Type } from '@/components/ui';
import { Sheet, SheetButton } from '@/components/ui/Sheet';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { Tinted } from '@/features/learner/home/DashboardKit';
import { type CalendarCategory, findCollision, formatHourLabel, suggestFreeSlots } from '@/lib/teacher-calendar';

import { buildStartISO, CALENDAR_CATEGORIES, type TeacherCalendarData } from './calendar-data';
import { countLearners, firstFreeStart, learnersBusy, planProblem, saysWhy, stillToCome } from './live-class';
import { SwitchRow } from './SwitchRow';
import { NEW_TUTORING, type TutoringDraft, tutoringInput, type TutoringLearner, TutoringSessionFields, type TutoringSessionInput } from './TutoringSessionFields';

const START_HOURS = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19] as const;
const DURATION_OPTIONS = [
  { label: '30 min', minutes: 30 },
  { label: '45 min', minutes: 45 },
  { label: '1 hour', minutes: 60 },
  { label: '1.5 hours', minutes: 90 },
] as const;

export interface NewCalendarEvent {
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
  /** Set for a live class: the class it is for, and whether to keep a time some of its learners don't have free. */
  liveClass?: { id: number; anyway: boolean };
}

interface AddEventProps {
  visible: boolean;
  data: TeacherCalendarData;
  initialDay: number;
  initialWeekly: boolean;
  /** The design's own sample title; a real form opens empty. */
  initialTitle?: string;
  /** The class it opens for, when it is one of the teacher's. */
  initialClass?: number;
  onClose: () => void;
  onSubmit: (event: NewCalendarEvent) => Promise<void>;
  learners: readonly TutoringLearner[];
}

/** The choice of a class: one of the teacher's, the teacher's calendar only, or none yet. */
type ForWhom = number | 'mine' | null;

export function AddEventSheet({ visible, data, initialDay, initialWeekly, initialTitle = '', initialClass, onClose, onSubmit, learners }: AddEventProps) {
  const dayNames = useMemo(() => data.days.map((d) => `${d.short} ${d.label}`), [data.days]);
  const [now] = useState(() => new Date());
  const [first] = useState(() => firstFreeStart(data.events, dayNames, initialDay, data.earliestSlot));
  const [title, setTitle] = useState(initialTitle);
  const [subtitle, setSubtitle] = useState('');
  const [category, setCategory] = useState<CalendarCategory>('school');
  const [forWhom, setForWhom] = useState<ForWhom>(initialWeekly ? 'mine' : (data.classes.find((c) => c.id === initialClass)?.id ?? null));
  const [dayIndex, setDayIndex] = useState(first.day);
  const [startHour, setStartHour] = useState<number>(first.start);
  const [durationMinutes, setDurationMinutes] = useState<number>(60);
  const [weekly, setWeekly] = useState(initialWeekly);
  const [meetingLink, setMeetingLink] = useState('');
  const [tutoring, setTutoring] = useState<TutoringDraft>(NEW_TUTORING);
  const [error, setError] = useState<string | null>(null);
  /** The learners who have something else then, in the server's words. */
  const [busy, setBusy] = useState('');
  const isTutoring = category === 'tutoring';
  const asksClass = category === 'school' && data.classes.length > 0;
  const live = asksClass && forWhom !== 'mine';
  const chosen = live ? data.classes.find((c) => c.id === forWhom) : undefined;

  const durationHrs = durationMinutes / 60;
  // A live class may be one of the timetable's own lessons, so only the server knows whether a lesson is in its way.
  const inTheWay = useMemo(() => (live ? data.events.filter((e) => e.source !== 'timetable') : data.events), [data.events, live]);
  const clash = useMemo(() => findCollision(inTheWay, dayIndex, startHour, durationHrs), [inTheWay, dayIndex, startHour, durationHrs]);
  const suggestions = useMemo(
    () => suggestFreeSlots(data.events, dayNames, dayIndex, durationHrs, 3, data.earliestSlot),
    [data.events, dayNames, dayIndex, durationHrs, data.earliestSlot],
  );

  /** A change to the form takes back what was said of it before. */
  const choose = (change: () => void) => {
    setBusy('');
    setError(null);
    change();
  };

  /** What to fix first, or the event to create. */
  const ready = (): string | NewCalendarEvent => {
    const startsAt = buildStartISO(data.weekStartISO, dayIndex, startHour);
    if (!title.trim()) return 'Enter a session title first.';
    if (clash) return `Time collision with "${clash.title}". Pick one of the free slots below.`;
    if (data.earliestSlot && !weekly && !stillToCome(startsAt, now)) return 'Choose a time that is still to come.';
    const problem = live ? planProblem({ classId: chosen?.id ?? null, title, startsAt, link: meetingLink }, now) : '';
    if (problem) return problem;
    const session = isTutoring ? tutoringInput(tutoring) : null;
    if (session && !session.ok) return session.error;
    return {
      title: title.trim(),
      subtitle: subtitle.trim(),
      category,
      dayIndex,
      startHour,
      durationMinutes,
      weekly: weekly && !isTutoring && !live,
      meetingLink: meetingLink.trim(),
      tutoring: session?.ok ? session.value : undefined,
      liveClass: chosen ? { id: chosen.id, anyway: busy !== '' } : undefined,
    };
  };

  const save = async () => {
    const event = ready();
    if (typeof event === 'string') {
      setError(event);
      return;
    }
    setError(null);
    try {
      await onSubmit(event);
      onClose();
    } catch (e) {
      const why = saysWhy(e, 'Could not schedule this event.');
      if (learnersBusy(e)) setBusy(why);
      else setError(why);
    }
  };

  return (
    <Sheet visible={visible} title="Schedule a Session" onClose={onClose}>
      <Field label="Title" value={title} onChangeText={(words) => choose(() => setTitle(words))} placeholder="e.g. O-Level Mathematics Revision" />
      {live ? null : <Field label="Note or group (optional)" value={subtitle} onChangeText={setSubtitle} placeholder="e.g. Senior 3 · Exam prep" />}

      <View style={s.settingGroup}>
        <Type role="meta">Category</Type>
        <ChipRow>
          {CALENDAR_CATEGORIES.map((c) => (
            <Chip key={c.key} label={c.shortLabel} selected={category === c.key} onPress={() => choose(() => setCategory(c.key))} />
          ))}
        </ChipRow>
      </View>

      {asksClass ? (
        <View style={s.settingGroup}>
          <Type role="meta">Which class</Type>
          <ChipRow>
            {data.classes.map((c) => (
              <Chip key={c.id} label={c.name} selected={forWhom === c.id} onPress={() => choose(() => setForWhom(c.id))} />
            ))}
            <Chip label="Only my calendar" selected={forWhom === 'mine'} onPress={() => choose(() => setForWhom('mine'))} />
          </ChipRow>
          {chosen ? <Type role="meta">{`${countLearners(chosen.learners)}, who are told and see it in Live Classes.`}</Type> : null}
        </View>
      ) : null}

      <View style={s.settingGroup}>
        <Type role="meta">Day</Type>
        <ChipRow>
          {data.days.map((d) => (
            <Chip key={d.iso} label={`${d.short} ${d.num}`} selected={dayIndex === d.index} onPress={() => choose(() => setDayIndex(d.index))} />
          ))}
        </ChipRow>
      </View>

      <View style={s.settingGroup}>
        <Type role="meta">Start time</Type>
        <ChipRow>
          {START_HOURS.map((h) => (
            <Chip key={h} label={formatHourLabel(h)} selected={startHour === h} onPress={() => choose(() => setStartHour(h))} />
          ))}
        </ChipRow>
      </View>

      <View style={s.settingGroup}>
        <Type role="meta">Duration</Type>
        <ChipRow>
          {DURATION_OPTIONS.map((opt) => (
            <Chip key={opt.minutes} label={opt.label} selected={durationMinutes === opt.minutes} onPress={() => choose(() => setDurationMinutes(opt.minutes))} />
          ))}
        </ChipRow>
      </View>

      {isTutoring ? (
        <TutoringSessionFields value={tutoring} onChange={setTutoring} learners={learners} />
      ) : (
        <>
          {live ? null : <SwitchRow label="Repeat every week" detail="Shows on this day and time every week." value={weekly} onValueChange={setWeekly} />}
          <Field
            label={live ? 'Meeting link' : 'Meeting link (optional)'}
            value={meetingLink}
            onChangeText={(link) => choose(() => setMeetingLink(link))}
            placeholder={live ? 'https://teams.microsoft.com/...' : 'https://meet.maple.school/...'}
            autoCapitalize="none"
          />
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
                    onPress={() =>
                      choose(() => {
                        setDayIndex(sg.day);
                        setStartHour(sg.start);
                      })
                    }
                  />
                ))}
              </ChipRow>
            </View>
          ) : null}
        </View>
      ) : null}

      {error ? <ErrorText message={error} /> : null}
      {busy ? (
        <Text style={s.busy} accessibilityLiveRegion="polite" accessibilityRole="alert">
          {busy.replace('move it anyway', 'plan it anyway')}
        </Text>
      ) : null}
      <SheetButton label={busy ? 'Plan it anyway' : 'Add to Calendar'} primary onPress={save} busyLabel="Scheduling…" />
    </Sheet>
  );
}

const s = StyleSheet.create({
  settingGroup: { gap: Space.xs },
  clashBox: { gap: Space.xs, padding: Space.sm, borderRadius: Radii.card, backgroundColor: Maple.errorSoft, borderWidth: 1, borderColor: Maple.error },
  busy: { ...TypeScale.bodySecondary, color: Maple.warningText, padding: Space.sm, borderRadius: Radii.controlLarge, backgroundColor: Maple.warningSoft },
});
