/** Exam centre setup's forms: the rooms and the centre's own terms, a sitting centre, and a proposed date. */
import { useState } from 'react';

import { DateField } from '@/features/learner/schools/ApplyParts';
import { Choice, Choices, FormLabel, FormMessage, FormRow, Input, PrimaryButton } from '@/features/shared/DesignForm';
import { FormSheet } from '@/features/shared/FormSheet';

import { type CentreVenue, type CentreVisit, type ExamCentrePage, hour, realDay, wholeNumber } from './examCentre';

/** What a save answers: nothing when it went through, or why it didn't. */
export type Saved = Promise<string>;

export interface OfferForm {
  rooms: number;
  roomCapacity: number;
  charge: number;
  registerBy: string;
}

export interface VenueForm {
  code: string;
  name: string;
  kind: 'main' | 'annex';
  hall: string;
  address: string;
  places: number;
}

interface SheetProps<T> {
  onSave: (v: T) => Saved;
  onClose: () => void;
}

const HOURS = ['08:00', '09:00', '10:00', '11:00', '12:00', '14:00', '15:00', '16:00'];
const text = (n: number | null | undefined) => (n == null ? '' : String(n));

/** The years a date may fall in: those of the board's last day and the year before it. */
const yearsTo = (day: string): number[] => {
  const last = Number(day.slice(0, 4)) || new Date().getFullYear();
  return [last - 1, last];
};

/** Runs a save, keeping the form open with the reason when it is refused. */
function useSave<T>({ onSave, onClose }: SheetProps<T>) {
  const [problem, setProblem] = useState('');
  const save = async (value: T | string) => {
    if (typeof value === 'string') return setProblem(value);
    const refused = await onSave(value);
    if (refused) return setProblem(refused);
    return onClose();
  };
  return { problem, save };
}

export function OfferSheet({ page, ...on }: SheetProps<OfferForm> & { page: ExamCentrePage }) {
  const { problem, save } = useSave(on);
  const [rooms, setRooms] = useState(text(page.offer?.rooms));
  const [seats, setSeats] = useState(text(page.offer?.room_capacity));
  const [charge, setCharge] = useState(text(page.offer?.centre_charge_ugx ?? 0));
  const [by, setBy] = useState(page.offer?.register_by ?? page.boardDeadline);
  const check = (): OfferForm | string => {
    const [r, c, fee] = [wholeNumber(rooms), wholeNumber(seats), wholeNumber(charge)];
    if (!r || !c) return 'Give the number of classrooms and how many candidates each seats.';
    if (fee === null) return 'Give your centre’s own charge in whole shillings, or 0.';
    if (!realDay(by) || by > page.boardDeadline) return 'Choose a registration deadline on or before the board’s own.';
    return { rooms: r, roomCapacity: c, charge: fee, registerBy: by };
  };
  return (
    <FormSheet visible title="Capacity and terms" onClose={on.onClose}>
      <FormRow>
        <Input label="Classrooms" value={rooms} onChangeText={setRooms} keyboardType="number-pad" />
        <Input label="Capacity per room" value={seats} onChangeText={setSeats} keyboardType="number-pad" />
      </FormRow>
      <FormRow>
        <Input label="Your centre’s charge per candidate (UGX)" value={charge} onChangeText={setCharge} keyboardType="number-pad" />
      </FormRow>
      <FormRow>
        <DateField label="Registration deadline" value={by} onChange={setBy} years={yearsTo(page.boardDeadline)} />
      </FormRow>
      <FormMessage text={problem} />
      <PrimaryButton label="Save" onPress={() => save(check())} />
    </FormSheet>
  );
}

export function VenueSheet({ venue, hasMain, ...on }: SheetProps<VenueForm> & { venue: CentreVenue | null; hasMain: boolean }) {
  const { problem, save } = useSave(on);
  const [f, setF] = useState({ code: venue?.code ?? '', name: venue?.name ?? '', kind: venue?.kind ?? (hasMain ? 'annex' : 'main'), hall: venue?.hall ?? '', address: venue?.address ?? '' } as const satisfies Omit<VenueForm, 'places'>);
  const [places, setPlaces] = useState(text(venue?.places ?? 0));
  const set = (key: 'code' | 'name' | 'hall' | 'address') => (value: string) => setF({ ...f, [key]: value });
  const check = (): VenueForm | string => {
    const n = wholeNumber(places);
    if (n === null) return 'Give the places this sitting centre takes.';
    if (!f.name.trim() || !f.code.trim()) return 'Give the sitting centre’s name and the board’s code.';
    return { ...f, places: n };
  };
  // What Maple has verified stays as it was verified; only the places move between sittings.
  const fixed = venue?.verified ?? false;
  return (
    <FormSheet visible title={venue ? venue.title : 'Add sitting centre'} onClose={on.onClose}>
      {fixed ? null : (
        <>
          <FormRow>
            <Input label="Name" value={f.name} onChangeText={set('name')} maxLength={200} />
          </FormRow>
          <FormRow>
            <Input label="Centre code" value={f.code} onChangeText={set('code')} autoCapitalize="characters" maxLength={16} placeholder="U0422" />
            <Input label="Hall" value={f.hall} onChangeText={set('hall')} maxLength={200} />
          </FormRow>
          <FormRow>
            <Input label="Address" value={f.address} onChangeText={set('address')} maxLength={200} />
          </FormRow>
          {venue || hasMain ? null : (
            <>
              <FormLabel>Type</FormLabel>
              <Choices>
                <Choice label="Main" on={f.kind === 'main'} onPress={() => setF({ ...f, kind: 'main' })} />
                <Choice label="Annex" on={f.kind === 'annex'} onPress={() => setF({ ...f, kind: 'annex' })} />
              </Choices>
            </>
          )}
        </>
      )}
      <FormRow>
        <Input label="External capacity in this window" value={places} onChangeText={setPlaces} keyboardType="number-pad" />
      </FormRow>
      <FormMessage text={problem} />
      <PrimaryButton label="Save" onPress={() => save(check())} />
    </FormSheet>
  );
}

export function VisitSheet({ visit, boardDeadline, ...on }: SheetProps<{ day: string; time: string }> & { visit: CentreVisit; boardDeadline: string }) {
  const { problem, save } = useSave(on);
  const [day, setDay] = useState(visit.day);
  const [time, setTime] = useState(visit.time || '10:00');
  const hours = HOURS.includes(time) ? HOURS : [...HOURS, time].sort();
  return (
    <FormSheet visible title={visit.label} onClose={on.onClose}>
      <FormRow>
        <DateField label="Date" value={day} onChange={setDay} years={yearsTo(boardDeadline)} />
      </FormRow>
      <FormLabel>Time</FormLabel>
      <Choices>
        {hours.map((h) => (
          <Choice key={h} label={hour(h)} on={h === time} onPress={() => setTime(h)} />
        ))}
      </Choices>
      <FormMessage text={problem} />
      <PrimaryButton label="Propose this time" onPress={() => save(realDay(day) ? { day, time } : 'Choose a date on the calendar.')} />
    </FormSheet>
  );
}
