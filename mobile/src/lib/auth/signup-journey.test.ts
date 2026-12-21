import { journeySource, journeyStep, visitId } from './signup-journey';

describe('how a visitor came to sign up', () => {
  test.each([
    [{}, '', 'direct'],
    [{}, 'https://maple.example/schools', 'direct'],
    [{ school: 'lakeview' }, 'https://lakeview.example/', 'school_link'],
    [{ ref: 'MPL-22' }, '', 'referral_code'],
    [{}, 'https://www.google.com/', 'search'],
    [{}, 'https://duckduckgo.com/?q=maple', 'search'],
    [{}, 'https://news.example/story', 'other'],
    [{}, 'android-app://com.example.chat', 'other'],
    [{}, 'not a link', 'direct'],
  ])('%o from "%s" is %s', (params, referrer, source) => {
    expect(journeySource(params, referrer, 'maple.example')).toBe(source);
  });
});

describe('the step a visitor is at', () => {
  it('is nothing until they begin the form', () => {
    expect(journeyStep({ role: 'learner', started: false, grade: '' })).toBe('');
  });
  it('is the class until a learner has chosen one', () => {
    expect(journeyStep({ role: 'learner', started: true, grade: '' })).toBe('class_choice');
    expect(journeyStep({ role: 'learner', started: true, grade: 'Senior 2' })).toBe('');
  });
  it('is the claim code for a parent, who joins through their child', () => {
    expect(journeyStep({ role: 'parent', started: true, grade: '' })).toBe('claim_code');
  });
  it('is nothing for a teacher or a school', () => {
    expect(journeyStep({ role: 'teacher', started: true, grade: '' })).toBe('');
  });
});

it('names each visit by a random id of its own', () => {
  const ids = new Set(Array.from({ length: 50 }, visitId));
  expect(ids.size).toBe(50);
  for (const id of ids) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});
