import { adaptCentreStep, type CentreStepInput, venuePlan } from './centreStep';

const input: CentreStepInput = {
  application: {
    id: 27041,
    reference: 'EX-27041',
    status: 'draft',
    sitting: { id: 12 },
    fees: { board_fee_ugx: 220000, registration_fee_ugx: 50000, examination_fee_ugx: 170000, centre_charge_ugx: 20000, total_ugx: 240000 },
  },
  centre: {
    centre: {
      school: 3,
      name: 'Lakeview International School',
      centre_number: 'U0421',
      capacity: 1200,
      places_left: 37,
      exam: 'UCE',
      exam_name: 'Uganda Certificate of Education',
      board: 'UNEB',
      board_name: 'Uganda National Examinations Board',
      country: 'Uganda',
      year: 2027,
    },
    venues: [
      { id: 11, code: 'U0421', name: 'Lakeview International School', kind: 'main', hall: 'Assembly Hall', address: 'Plot 18, Lakeview Road', capacity: 1200, lat: 0.3239, lng: 32.5796 },
      { id: 12, code: 'U0422', name: 'Lakeview Annex', kind: 'annex', hall: 'Main Hall', address: 'Plot 22, Annex Close', capacity: 1500, lat: 0.3221, lng: 32.5848 },
    ],
  },
  offers: [
    { code: 'PLE', name: 'Primary Leaving Examination', board: 'UNEB', country: 'Uganda', level: 'Primary', years: [] },
    { code: 'UCE', name: 'Uganda Certificate of Education', board: 'UNEB', country: 'Uganda', level: 'O-Level', years: [2027] },
  ],
};

describe('the Centre step', () => {
  it('names the selected examination and its board in full, with the sitting', () => {
    const step = adaptCentreStep(input);
    expect(step.exam).toEqual({ title: 'Uganda Certificate of Education (UCE)', board: 'Uganda National Examinations Board (UNEB)', badge: 'UCE 2027' });
    expect(step.boards).toEqual([{ key: 'Uganda|UNEB', label: 'Uganda — UNEB', boardName: 'Uganda National Examinations Board', sittings: 'UCE 2027', current: true, flag: 'uganda' }]);
  });

  it('shows the registration centre and the chosen sitting venue with their numbers, addresses and places', () => {
    const step = adaptCentreStep(input);
    expect(step.registration).toMatchObject({ name: 'Lakeview International School', number: 'U0421', address: 'Plot 18, Lakeview Road', capacity: '1,200 candidates' });
    expect(step.sittingId).toBe(12);
    expect(step.venues.map((v) => v.label)).toEqual(['Lakeview International School (U0421)', 'Lakeview Annex (U0422)']);
    expect(step.placesOpen).toBe(true);
    expect(step.mapTitle).toBe('Lakeview International School & Lakeview Annex');
  });

  it("sits the candidate at the centre's own venue until they choose another", () => {
    const step = adaptCentreStep({ ...input, application: { ...input.application, sitting: null } });
    expect(step.sittingId).toBe(11);
  });

  it('breaks the fee down as the board and the centre set it', () => {
    const step = adaptCentreStep(input);
    expect(step.fees).toEqual({
      title: 'Fee breakdown (UCE 2027)',
      lines: [
        { label: 'Registration fee (UNEB)', amount: 'UGX 50,000' },
        { label: 'Examination fee (per candidate)', amount: 'UGX 170,000' },
        { label: 'Centre administration fee', amount: 'UGX 20,000' },
      ],
      total: 'UGX 240,000',
    });
  });

  it('says when the centre has no places left, and keeps a sent application as it is', () => {
    const open = adaptCentreStep({ ...input, centre: { ...input.centre, centre: { ...input.centre.centre, capacity: null, places_left: null } } });
    expect([open.placesOpen, open.registration.capacity, open.registration.places]).toEqual([true, 'Not given', '']);
    const full = adaptCentreStep({ ...input, centre: { ...input.centre, centre: { ...input.centre.centre, places_left: 0 } } });
    expect(full.placesOpen).toBe(false);
    expect(adaptCentreStep(input).editable).toBe(true);
    expect(adaptCentreStep({ ...input, application: { ...input.application, status: 'under_review' } }).editable).toBe(false);
  });
});

describe('the centre location plan', () => {
  it('places the venues by their coordinates inside the frame, north up, with a true scale bar', () => {
    const plan = venuePlan(input.centre.venues, { width: 800, height: 220, pad: 60 });
    expect(plan.points).toHaveLength(2);
    const [main, annex] = plan.points;
    // The annex is east and south of the school.
    expect(annex.x).toBeGreaterThan(main.x);
    expect(annex.y).toBeGreaterThan(main.y);
    for (const p of plan.points) {
      expect(p.x).toBeGreaterThanOrEqual(60);
      expect(p.x).toBeLessThanOrEqual(740);
    }
    // About 600 m apart: the bar is a round distance, and its length matches the venues' spacing.
    expect([100, 250, 500, 1000]).toContain(plan.scale.metres);
    const metresPerPixel = 610 / Math.hypot(annex.x - main.x, annex.y - main.y);
    expect(plan.scale.metres / plan.scale.pixels).toBeCloseTo(metresPerPixel, -1);
  });

  it('draws nothing for venues without coordinates', () => {
    expect(venuePlan([{ ...input.centre.venues[0], lat: null, lng: null }], { width: 800, height: 220, pad: 60 }).points).toEqual([]);
  });
});
