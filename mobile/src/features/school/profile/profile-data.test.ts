import { formFromDesign, profileFromApi, type ProfileState } from './profile-data';

const base = 'http://api.test';

function page(over: Record<string, unknown> = {}) {
  return {
    form: {
      name: 'Kampala Hill School',
      type: 'Secondary School',
      ownership: 'Private',
      established: '2012',
      registration: 'PSS/3421/2012',
      description: 'A school in Entebbe.',
      country: 'Uganda',
      district: 'Wakiso',
      town: 'Entebbe',
      address: 'Plot 45, Airport Road, Entebbe',
      map: { lat: 0.05, lng: 32.46 },
      curricula: ['UNEB'],
      levels: ['O-Level', 'A-Level'],
      programs: ['STEM', 'Sciences'],
      facilities: ['Library'],
      admissions: { opens: '15 Oct 2026', deadline: '20 Dec 2026', fee_min: 1400000, fee_max: 1900000, requirements: ['Birth certificate'] },
      external: false,
      contact: { phone: '+256 414 320 112', email: 'admissions@school.example', website: 'school.maple.school' },
    },
    done: ['basic', 'academics'] as ('basic' | 'academics')[],
    listed: true,
    slug: 'kampala-hill',
    stay: 'Day & Boarding' as string | null,
    published_at: null,
    draft_saved_at: null,
    policy_accepted: true,
    performance: { exam: 'UCE', year: 2025, pass_rate: 96, source: 'UNEB UCE 2025 results', verified: true },
    exam_centre: { boards: ['UNEB'], exams: ['UCE', 'UACE'], verified: true },
    gallery: ['/api/v1/site/assets/network/a.png', '/api/v1/site/assets/network/b.png'],
    crest_url: '/api/v1/site/assets/network/crest.png',
    pending_results: 0,
    pending_photos: 0,
    options: { types: ['Secondary School'], ownership: ['Private'], countries: ['Uganda'], districts: ['Wakiso'], programs: ['STEM', 'Sciences', 'ICT'] },
    ...over,
  };
}

describe('profileFromApi', () => {
  it('draws the form, choices and verified figures in the design’s shape', () => {
    const p = profileFromApi(page(), base);
    expect(p.basic).toMatchObject({ name: 'Kampala Hill School', established: '2012', district: 'Wakiso' });
    expect(p.options.districts).toEqual(['Wakiso']);
    expect(p.academics).toEqual({ curricula: ['UNEB'], levels: ['O-Level', 'A-Level'], programs: ['STEM', 'Sciences'], allPrograms: ['STEM', 'Sciences', 'ICT'] });
    expect(p.performance).toEqual({ exam: 'UCE', year: '2025', passRate: '96', source: 'UNEB UCE 2025 results', verified: true });
    expect(p.performanceVerified).toBe(true);
    expect(p.admissions).toEqual({ opens: '15 Oct 2026', deadline: '20 Dec 2026', feeMin: '1,400,000', feeMax: '1,900,000', requirements: ['Birth certificate'] });
    expect(p.exams).toEqual({ centre: true, boards: ['UNEB'], exams: ['UCE', 'UACE'], external: false });
    expect(p.done).toEqual(['basic', 'academics']);
  });

  it('serves the gallery, cover and crest from the API', () => {
    const p = profileFromApi(page(), base);
    expect(p.gallery).toEqual([{ uri: 'http://api.test/api/v1/site/assets/network/a.png' }, { uri: 'http://api.test/api/v1/site/assets/network/b.png' }]);
    expect(p.preview.photo).toEqual({ uri: 'http://api.test/api/v1/site/assets/network/a.png' });
    expect(p.preview.crest).toEqual({ uri: 'http://api.test/api/v1/site/assets/network/crest.png' });
  });

  it('names the highlights the listing earns, in the design’s words', () => {
    expect(profileFromApi(page(), base).preview.highlights.map((h) => h.label)).toEqual(['O-Level\nA-Level', 'Day &\nBoarding', 'Strong\nPerformance', 'Modern\nFacilities']);
    const bare = profileFromApi(page({ performance: null, stay: null, form: { ...page().form, facilities: [] } }), base);
    expect(bare.preview.highlights.map((h) => h.label)).toEqual(['O-Level\nA-Level']);
  });

  it('says results are unverified, and there is no centre, when Maple hasn’t confirmed them', () => {
    const p = profileFromApi(page({ performance: null, exam_centre: null }), base);
    expect(p.performance).toEqual({ exam: 'No results', year: 'none yet', passRate: '—', source: 'no results verified yet', verified: false });
    expect(p.performanceVerified).toBe(true);
    expect(p.exams).toEqual({ centre: false, boards: [], exams: [], external: false });
  });

  it('blocks publishing on results that wait for Maple', () => {
    const p = profileFromApi(page({ performance: { exam: 'UCE', year: 2026, pass_rate: 91, source: 'x', verified: false } }), base);
    expect(p.performanceVerified).toBe(false);
  });
});

describe('formFromDesign', () => {
  const state: ProfileState = {
    basic: { name: 'Kampala Hill School', type: 'Secondary School', ownership: 'Private', established: '2012', registration: '', description: 'A school.', country: 'Uganda', district: 'Wakiso', town: 'Entebbe', address: 'Plot 45' },
    levels: ['O-Level'],
    programs: ['STEM'],
    facilities: ['Library'],
    admissions: { opens: '15 Oct 2026', deadline: '20 Dec 2026', feeMin: '1,400,000', feeMax: '', requirements: ['Birth certificate'] },
    exams: { centre: true, boards: ['UNEB'], exams: ['UCE'], external: true },
    contact: { phone: '+256', email: 'a@b.example', website: '' },
  };

  it('sends the page’s state as the API’s form, reading the fees as numbers', () => {
    const f = formFromDesign(state, ['UNEB'], { lat: 0.05, lng: 32.46 });
    expect(f.admissions).toEqual({ opens: '15 Oct 2026', deadline: '20 Dec 2026', fee_min: 1400000, fee_max: null, requirements: ['Birth certificate'] });
    expect(f).toMatchObject({ name: 'Kampala Hill School', curricula: ['UNEB'], levels: ['O-Level'], external: true, map: { lat: 0.05, lng: 32.46 } });
    expect(f.contact).toEqual({ phone: '+256', email: 'a@b.example', website: '' });
  });
});
