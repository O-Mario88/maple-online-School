import { BOARDS, CURRICULUMS_HERO, nextScene, SCENES, STEPS } from './content';

describe('the Curriculums page copy', () => {
  it('sends each board to its own subjects in the catalogue', () => {
    expect(BOARDS.map((b) => [b.title, b.href])).toEqual([
      ['UNEB (Uganda)', '/explore?q=UNEB'],
      ['KCSE and CBC (Kenya)', '/explore?q=KCSE'],
      ['WAEC (West Africa)', '/explore?q=WAEC'],
      ['Cambridge IGCSE and A Level', '/explore?q=Cambridge'],
    ]);
  });

  it('splits the headline so only its last words take the gold italic', () => {
    expect(`${CURRICULUMS_HERO.title} ${CURRICULUMS_HERO.accent}`).toBe('Lessons mapped to the curriculum you sit');
  });

  it('explains alignment in three steps, each with a title and a line', () => {
    expect(STEPS.map((s) => s.title)).toEqual(['Mapped topic by topic', 'Updated with the syllabus', 'Practised the exam way']);
    for (const s of STEPS) expect(s.body.length).toBeGreaterThan(20);
  });
});

describe('the how-it-works walkthrough', () => {
  it('follows one lesson from the syllabus to the exam', () => {
    expect(SCENES.map((s) => s.title)).toEqual(['Pick your board and class', 'Every lesson names its syllabus outcome', 'Practise in the exam’s own style']);
  });

  it('plays forward and stops on the last scene', () => {
    expect(nextScene(0, SCENES.length)).toBe(1);
    expect(nextScene(SCENES.length - 1, SCENES.length)).toBeNull();
  });
});
