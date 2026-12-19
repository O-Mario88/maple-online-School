import { adaptExamHome, type ExamHomeApi } from './examHome';

const school = (over: Partial<ExamHomeApi['saved'][number]> = {}): ExamHomeApi['saved'][number] => ({
  id: 7,
  slug: 'lakeview',
  name: 'Lakeview College',
  place: 'Kampala, Uganda',
  centre_number: 'U0421',
  photo: 'https://cdn.test/network/sn-school-lakeview.png',
  ...over,
});

const api: ExamHomeApi = {
  exams: [
    { code: 'PLE', name: 'Primary Leaving Examination', board: 'UNEB', country: 'Uganda', level: 'primary', years: [] },
    { code: 'UCE', name: 'Uganda Certificate of Education', board: 'UNEB', country: 'Uganda', level: 'o_level', years: [2027] },
    { code: 'UACE', name: 'Uganda Advanced Certificate of Education', board: 'UNEB', country: 'Uganda', level: 'a_level', years: [2027, 2028] },
  ],
  application: {
    id: 27041,
    reference: 'EX-27041',
    exam: 'UCE',
    year: 2027,
    status: 'draft',
    step: 'apply',
    draft_step: 'candidate',
    school: school(),
    sitting: { id: 3, code: 'U0422', name: 'Lakeview Annex', hall: 'Main Hall', address: 'Plot 22', capacity: 240 },
  },
  step: 'apply',
  saved: [school(), school({ id: 8, slug: 'kira-heights', name: 'Kira Heights', place: 'Kira, Uganda', centre_number: 'U0387', photo: null })],
};

describe('adaptExamHome', () => {
  it('draws the application with its board centre number and separate sitting venue', () => {
    const page = adaptExamHome(api);
    expect(page.application).toEqual(
      expect.objectContaining({
        id: 27041,
        status: 'Draft',
        tone: 'amber',
        school: 'Lakeview College',
        centre: 'UNEB centre no. U0421',
        sitting: 'Lakeview Annex (U0422)',
        hall: 'Main Hall',
        action: 'Continue application',
      }),
    );
  });

  it('chooses the application’s sitting, and offers only the years Maple has verified', () => {
    const page = adaptExamHome(api);
    expect(page.choice).toEqual({ country: 'Uganda', board: 'UNEB', exam: 'UCE', year: 2027 });
    expect(page.countries).toEqual(['Uganda']);
    expect(page.exams.map((e) => e.code)).toEqual(['UCE', 'UACE']);
    expect(page.yearsFor('UACE')).toEqual([2027, 2028]);
  });

  it('marks the journey up to the application’s step', () => {
    const page = adaptExamHome(api);
    expect(page.steps.map((s) => [s.key, s.state])).toEqual([
      ['choose', 'done'],
      ['apply', 'current'],
      ['visit', 'next'],
      ['confirm', 'next'],
    ]);
  });

  it('lists saved schools with their centre numbers, and no photo where there is none', () => {
    const page = adaptExamHome(api);
    expect(page.saved.map((s) => [s.name, s.place, s.centre])).toEqual([
      ['Lakeview College', 'Kampala, Uganda', 'UNEB centre no. U0421'],
      ['Kira Heights', 'Kira, Uganda', 'UNEB centre no. U0387'],
    ]);
    expect(page.saved[0].photo).toEqual({ uri: 'https://cdn.test/network/sn-school-lakeview.png' });
    expect(page.saved[1].photo).toBeUndefined();
  });

  it('starts at choosing a centre when there is no application, on the first open sitting', () => {
    const page = adaptExamHome({ ...api, application: null, step: 'choose', saved: [school({ centre_number: '' })] });
    expect(page.application).toBeUndefined();
    expect(page.choice).toEqual({ country: 'Uganda', board: 'UNEB', exam: 'UCE', year: 2027 });
    expect(page.steps[0].state).toBe('current');
    expect(page.saved[0].centre).toBe('');
  });

  it("loads a photo the API serves from its own address from the API, not from the app's", () => {
    const page = adaptExamHome({ ...api, saved: [school({ photo: '/api/v1/site/assets/network/sn-school-lakeview.png' })] }, 'http://localhost:8093/');
    expect(page.saved[0].photo).toEqual({ uri: 'http://localhost:8093/api/v1/site/assets/network/sn-school-lakeview.png' });
  });

  it('says to view an application once it has been sent', () => {
    const page = adaptExamHome({ ...api, application: { ...api.application!, status: 'under_review', step: 'apply' } });
    expect(page.application?.status).toBe('Under review');
    expect(page.application?.action).toBe('View application');
  });
});
