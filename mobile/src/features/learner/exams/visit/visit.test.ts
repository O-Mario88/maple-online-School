import { adaptPass, adaptVisit, bookingProblem, clock, code39, longDay, monthGrid, type VisitInput } from './visit';

const slot = (id: number, day: string, hour: string, open = true, mine = false) => ({
  id,
  starts_at: `${day}T${hour}:00:00Z`,
  ends_at: `${day}T${hour}:30:00Z`,
  location: 'Lakeview International School',
  office: 'Examinations Office',
  open,
  mine,
});

const venue = { id: 1, code: 'U0421', name: 'Lakeview International School', kind: 'main' as const, hall: 'Assembly Hall', address: 'Plot 18, Kampala', capacity: 1200, lat: 0.3239, lng: 32.5796 };

const input = (over: Partial<VisitInput['application']> = {}, slots = [slot(1, '2027-02-16', '06'), slot(2, '2027-02-17', '08', true, true), slot(3, '2027-02-17', '11', false), slot(4, '2027-03-01', '06')]): VisitInput => ({
  application: {
    id: 27063,
    reference: 'EX-27063',
    learner_name: 'Stella Kirabo',
    status: 'appointment_scheduled',
    exam: 'UCE',
    year: 2027,
    sitting: { id: 2, code: 'U0422', name: 'Lakeview Annex', hall: 'Main Hall', address: 'Plot 22', capacity: 1500 },
    requirement: { id: 1, version: 1, category: 'private', documents: [] },
    appointment: { slot: 2, starts_at: '2027-02-17T08:00:00Z', ends_at: '2027-02-17T08:30:00Z', location: 'Lakeview International School', office: 'Examinations Office', bring: '' },
    ...over,
  },
  centre: {
    centre: {
      school: 1,
      name: 'Lakeview International School',
      centre_number: 'U0421',
      capacity: 1200,
      places_left: 10,
      exam: 'UCE',
      exam_name: 'Uganda Certificate of Education',
      board: 'UNEB',
      board_name: 'Uganda National Examinations Board',
      country: 'Uganda',
      year: 2027,
    },
    venues: [venue, { ...venue, id: 2, code: 'U0422', name: 'Lakeview Annex', kind: 'annex' as const }],
  },
  slots,
});

describe('the visit in person', () => {
  it('reads times in East African Time wherever the device is', () => {
    expect(clock('2027-02-17T08:00:00Z')).toBe('11:00');
    expect(longDay('2027-02-16T22:30:00Z')).toBe('Wednesday, 17 February 2027');
  });

  it('groups the centre’s times by day, and opens on the one the learner holds', () => {
    const page = adaptVisit(input());
    expect(Object.keys(page.days)).toEqual(['2027-02-16', '2027-02-17', '2027-03-01']);
    expect(page.days['2027-02-17'].map((t) => [t.label, t.open])).toEqual([
      ['11:00 – 11:30', true],
      ['14:00 – 14:30', false],
    ]);
    expect(page.months).toEqual(['2027-02', '2027-03']);
    expect([page.chosenDay, page.chosenSlot]).toEqual(['2027-02-17', 2]);
    expect(page.place).toEqual({ name: 'Lakeview International School (U0421)', line: 'Examinations Office, Plot 18, Kampala' });
    expect(page.sitting?.name).toBe('Lakeview Annex (U0422)');
    expect(page.moving).toBe(true);
  });

  it('starts on the first day with a place when nothing is booked, and says when there is none', () => {
    const fresh = adaptVisit(input({ status: 'accepted', appointment: null }, [slot(3, '2027-02-17', '11', false), slot(4, '2027-03-01', '06')]));
    expect([fresh.chosenDay, fresh.chosenSlot, fresh.moving]).toEqual(['2027-03-01', null, false]);
    expect(adaptVisit(input({ status: 'accepted', appointment: null }, [])).months).toEqual([]);
  });

  it('asks for a new time before it books', () => {
    const page = adaptVisit(input());
    expect(bookingProblem(page, null)).toBe('Choose a date and a time first.');
    expect(bookingProblem(page, 2)).toBe('This is the time you already have. Choose another to move your visit.');
    expect(bookingProblem(page, 1)).toBe('');
  });

  it('lays a month out from Monday', () => {
    const feb = monthGrid('2027-02');
    expect(feb.title).toBe('February 2027');
    expect(feb.weeks).toHaveLength(4);
    expect(feb.weeks[2][2]).toEqual({ key: '2027-02-17', day: 17 });
    expect(monthGrid('2026-12').weeks[0].map((d) => d?.day ?? 0)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it('keeps the board’s registration pending on the pass', () => {
    const pass = adaptPass(input());
    expect(pass.day).toBe('Wednesday, 17 February 2027');
    expect(pass.time).toBe('11:00 – 11:30 EAT');
    expect(pass.facts.map((f) => f.value)).toEqual(['Stella Kirabo', 'EX-27063', 'Private candidate', 'UCE (Uganda Certificate of Education)', '2027', 'Uganda']);
    expect(pass.board.status).toBe('Official UNEB registration: Pending');
    expect(pass.sitting).toBe('Lakeview Annex (U0422) – Main Hall');
  });

  it('spells a reference in Code 39 between its start and stop', () => {
    const bars = code39('EX-0');
    expect(bars).toHaveLength(59);
    expect(bars.slice(0, 9)).toEqual([1, 3, 1, 1, 3, 1, 3, 1, 1]);
    expect(bars.slice(-9)).toEqual(bars.slice(0, 9));
    expect(code39('é')).toEqual([]);
  });
});
