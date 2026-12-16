import type { components } from '@/lib/api/schema';

import { directoryFromApi } from './compass-data';

type Api = components['schemas']['Universities'];
type ApiProgram = components['schemas']['CompassProgram'];

const BASE = 'https://api.example.test';
const program = (over: Partial<ApiProgram> = {}): ApiProgram => ({
  id: 'klu-bns',
  university_id: 'kampala-lakes-university',
  title: 'Bachelor of Nursing Science',
  award: 'Bachelor',
  faculty: 'Health Sciences',
  campus: 'Main campus, Kampala',
  years: '4 years',
  mode: 'Full-time',
  essentials: ['Biology', 'Chemistry'],
  minimum: 'Two principal passes at UACE',
  fees_minor: 210_000_000,
  currency: 'UGX',
  accreditation: { status: 'accredited', verified_on: '2026-03-01', evidence: 'NCHE program accreditation' },
  deadline: '2027-02-28',
  scholarship_ids: ['health-futures'],
  ...over,
});
const api = (over: Partial<Api> = {}): Api => ({
  directory_hero: '/api/v1/site/assets/careers/hero.png',
  universities: [
    {
      id: 'kampala-lakes-university',
      name: 'Kampala Lakes University',
      type: 'University',
      ownership: 'Private',
      students: 18400,
      faculties: 7,
      town: 'Kampala',
      photo: '/api/v1/site/assets/careers/klu.png',
      crest: null,
      about: 'Health sciences and engineering.',
      campuses: ['Main campus, Kampala'],
      facilities: ['Library'],
      verification: { status: 'verified', source: 'NCHE recognised institutions directory', on: '2026-06-10' },
    },
    {
      id: 'odd-place',
      name: 'Somewhere',
      type: 'Space Academy',
      ownership: 'Public',
      students: 1,
      faculties: 1,
      town: 'Nowhere',
      photo: null,
      crest: null,
      about: '',
      campuses: [],
      facilities: [],
      verification: { status: 'verified', source: '', on: '2026-01-01' },
    },
  ],
  programs: [program(), program({ id: 'odd', university_id: 'odd-place' }), program({ id: 'usd', currency: 'USD' }), program({ id: 'phd', award: 'Doctorate' })],
  scholarships: [
    { id: 'health-futures', title: 'Health Futures', provider: 'Kampala Lakes University', amount: 'Full tuition', type: 'Full tuition', eligibility: 'UACE.', deadline: '2027-01-31', level: 'Undergraduate', area: 'health', icon: 'cap', tint: '#EAF0F8', color: '#2D4A6E' },
  ],
  events: [],
  ...over,
});

describe('the University & Programs Directory from the API', () => {
  it('draws the institutions Maple published, with their pictures from the API', () => {
    const cc = directoryFromApi(api(), BASE);
    expect(cc.universities.map((u) => u.id)).toEqual(['kampala-lakes-university']);
    expect(cc.universities[0]).toMatchObject({ name: 'Kampala Lakes University', students: 18400, photo: { uri: `${BASE}/api/v1/site/assets/careers/klu.png` }, crest: undefined });
    expect(cc.photos.directoryHero).toEqual({ uri: `${BASE}/api/v1/site/assets/careers/hero.png` });
  });

  it('gives a program’s fees in shillings, and keeps only shilling programs at an institution it draws', () => {
    const cc = directoryFromApi(api(), BASE);
    expect(cc.programs.map((p) => p.id)).toEqual(['klu-bns']);
    expect(cc.programs[0]).toMatchObject({ universityId: 'kampala-lakes-university', feesUGX: 2_100_000, scholarshipIds: ['health-futures'] });
    expect(cc.programs[0].accreditation).toEqual({ status: 'accredited', verifiedOn: '2026-03-01', evidence: 'NCHE program accreditation' });
  });

  it('keeps the scholarships programs point to', () => {
    expect(directoryFromApi(api(), BASE).scholarships.map((s) => s.id)).toEqual(['health-futures']);
  });

  it('starts a visitor with nothing saved, no subjects and no careers', () => {
    const cc = directoryFromApi(api(), BASE);
    expect(cc.learner.subjects).toEqual([]);
    expect(cc.saved.programs).toEqual([]);
    expect(cc.careers).toEqual([]);
  });
});
