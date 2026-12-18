import type { components } from '@/lib/api/schema';

import type { ApiNetPost } from './from-api';
import { profileFrom, schoolCardFrom } from './live-profile';

type ApiSchool = components['schemas']['NetworkSchool'];
const NOW = new Date('2026-11-08T10:00:00Z');
const art = { banner: 1, crest: 2, photo: 3 };

const school = {
  id: 9,
  slug: 'riverside-secondary',
  name: 'Riverside Secondary School',
  town: 'Kampala',
  district: 'Kampala',
  curricula: ['UNEB'],
  levels: ['O’Level', 'A’Level'],
  stay: 'Day & Boarding',
  mode: 'Physical',
  programs: ['STEM', 'Arts', 'Sports'],
  facilities: [],
  blurb: 'A leading secondary school nurturing confident learners.',
  pass_rate: { rate: 98, board: 'UNEB', exam: 'UCE', year: 2025, source: 'UNEB results' },
  learners: 1200,
  established: 2014,
  scholarships: false,
  admissions: { opens: null, deadline: '2026-12-15', fee_min_ugx: null, fee_max_ugx: null, requirements: ['Latest report card', 'Entry assessment'] },
  exam_centre: null,
  vacancies: [{ id: 1, title: 'Mathematics Teacher', kind: 'Full-time', closes_on: '2026-11-30', subjects: ['Mathematics'] }],
  apply: { intake: '2027', fee_ugx: null, programs: [], documents: [] },
  views: 10,
  listed_at: '2026-01-01T00:00:00Z',
  featured: false,
  kind: null,
  teachers: 0,
  photos: [],
  crest: null,
  photo: null,
} as unknown as ApiSchool;

const post = (over: Partial<ApiNetPost>): ApiNetPost => ({
  id: 1,
  kind: 'post',
  scope: 'public',
  class: null,
  status: 'published',
  subject: '',
  title: '',
  body: 'Our Robotics Team wins the National STEM Challenge!',
  created_at: '2026-11-08T08:00:00Z',
  due_at: null,
  author: { id: 3, name: 'Jane Head', role: 'teacher', place: '', photo_url: null },
  school: { id: 9, name: 'Riverside Secondary School', kind: 'secondary', verified: true },
  level_name: '',
  images: ['/m/a/'],
  resource: null,
  answers_visible: 'open',
  likes: 0,
  helpfuls: 0,
  joins: 0,
  comments: 0,
  answers: 0,
  liked: false,
  helpful: false,
  saved: false,
  joined: false,
  answered: false,
  following: true,
  shares: 0,
  concept: null,
  ...over,
});

describe("a real school's network profile", () => {
  const sp = profileFrom(school, [post({}), post({ id: 2, kind: 'event', title: 'Open Day', body: 'Tour the campus.', due_at: '2026-11-12T07:00:00Z' }), post({ id: 3, school: null })], {
    apiBase: 'http://api',
    now: NOW,
    art,
  });

  it("says who the school is from its listing, with only the numbers it published", () => {
    expect(sp).toMatchObject({ id: 9, slug: 'riverside-secondary', name: 'Riverside Secondary School', verified: true, place: 'Kampala, Uganda', following: true });
    expect(sp.about.body).toBe('A leading secondary school nurturing confident learners.');
    expect(sp.about.chips.map((c) => c.label)).toEqual(['O’Level & A’Level', 'Day & Boarding', 'STEM, Arts & Sports']);
    expect(sp.highlights.map((h) => [h.label, h.value])).toEqual([
      ['Learners', '1,200'],
      ['Pass Rate', '98%'],
      ['Programs', '3'],
      ['Years', '12'],
    ]);
  });

  it("fills the tabs from its admissions, vacancies and own posts", () => {
    expect(sp.admissions).toEqual({ status: 'Now Open', detail: 'Apply by 15 Dec 2026.', steps: ['Latest report card', 'Entry assessment'] });
    expect(sp.jobs).toEqual([{ title: 'Mathematics Teacher', meta: 'Full-time · Kampala · Apply by: 30 Nov 2026' }]);
    expect(sp.posts.map((p) => p.id)).toEqual(['1', '2']);
    expect(sp.events).toEqual([{ month: 'NOV', day: '12', title: 'Open Day', detail: 'Tour the campus.' }]);
    expect(sp.gallery).toEqual([{ uri: 'http://api/m/a/' }, { uri: 'http://api/m/a/' }]);
    expect(sp.updates[0]).toMatchObject({ title: 'Our Robotics Team wins the National STEM Challenge!', ago: '2h ago' });
  });

  it('names its latest update by the post’s first sentence, keeping an emoji that ends it', () => {
    const long = post({ body: 'Our Robotics Team Wins National STEM Challenge! 🏆 Thank you to our teachers, parents and partners.' });
    const withLong = profileFrom(school, [long], { apiBase: 'http://api', now: NOW, art });
    expect(withLong.updates[0].title).toBe('Our Robotics Team Wins National STEM Challenge! 🏆');
  });

  it('leaves out a pass rate or age the school never published', () => {
    const quiet = profileFrom({ ...school, pass_rate: null, established: null, learners: 0 }, [], { apiBase: '', now: NOW, art });
    expect(quiet.highlights.map((h) => h.label)).toEqual(['Programs']);
    expect(quiet.updates).toEqual([]);
    expect(quiet.gallery).toEqual([]);
  });
});

describe("a school that published its type, teachers, crest and photos", () => {
  const published = {
    ...school,
    kind: 'Secondary School',
    teachers: 25,
    crest: 'http://api/media/crest.png',
    photos: ['http://api/media/campus.jpg', 'http://api/media/robotics.jpg', 'http://api/media/trophy.jpg'],
  } as ApiSchool;
  const sp = profileFrom(published, [post({})], { apiBase: 'http://api', now: NOW, art });

  it('is drawn with its own type, crest and pictures instead of the stand-ins', () => {
    expect(sp.kind).toBe('Secondary School');
    expect(sp.crest).toEqual({ uri: 'http://api/media/crest.png' });
    expect(sp.banner).toEqual({ uri: 'http://api/media/campus.jpg' });
    expect(sp.about.photo).toEqual({ uri: 'http://api/media/robotics.jpg' });
    // The gallery is its photos after the campus, then its posts' pictures.
    expect(sp.gallery).toEqual([{ uri: 'http://api/media/robotics.jpg' }, { uri: 'http://api/media/trophy.jpg' }, { uri: 'http://api/m/a/' }]);
  });

  it('counts its teachers in the highlights, and its own posts carry its crest without a follow button', () => {
    expect(sp.highlights.map((h) => [h.label, h.value])).toEqual([
      ['Learners', '1,200'],
      ['Pass Rate', '98%'],
      ['Teachers', '25'],
      ['Years', '12'],
    ]);
    expect(sp.posts[0].author.avatar).toEqual({ uri: 'http://api/media/crest.png' });
    expect(sp.posts[0].follow).toBe(false);
  });
});

describe("a listed school's card in the feed's right column", () => {
  it('shows what it published and links each button to the real place', () => {
    const card = schoolCardFrom(school, { photo: 3, crest: 2 }, NOW);
    expect(card).toMatchObject({ id: 9, name: 'Riverside Secondary School', verified: true, place: 'Kampala, Uganda', action: 'Apply Now', follow: true });
    expect(card.featured).toBe(false);
    // As the design's card: learners, then each list or phrase split over its two lines.
    expect(card.stats.map((x) => [x.value, x.label])).toEqual([
      ['1,200', 'Learners'],
      ['UNEB', 'Curriculum'],
      ['Day', '& Boarding'],
      ['STEM, Arts', '& Sports'],
    ]);
    expect(card.links).toEqual(['View Profile', 'Admissions Info']);
    expect(schoolCardFrom({ ...school, featured: true, curricula: ['A Level', 'IGCSE'], stay: 'Day' }, { photo: 3, crest: 2 }, NOW)).toMatchObject({
      featured: true,
      stats: expect.arrayContaining([expect.objectContaining({ value: 'A Level,', label: 'IGCSE' }), expect.objectContaining({ value: 'Day', label: 'School' })]),
    });
    expect(card.go).toEqual({ 'Apply Now': '/learn/apply?school=9', 'View Profile': '/network/schools/riverside-secondary', 'Admissions Info': '/network/schools/riverside-secondary' });
  });
});
