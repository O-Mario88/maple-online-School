import { MAX_MESSAGE, moderate, onTheBoard, rankMembers } from './squad';

/** The cases the Go rule (api/internal/safety) is tested on too, so the two copies cannot drift. */
const messageCases: { text: string; held: string }[] = require('../../../api/internal/safety/testdata/message_cases.json');

describe('moderate', () => {
  it('lets ordinary study talk through, maths included', () => {
    expect(moderate('Solve 3(x - 2) = 2x + 7, then check with x = 13')).toEqual({ ok: true, text: 'Solve 3(x - 2) = 2x + 7, then check with x = 13' });
    expect(moderate('We have done 68/100 questions!').ok).toBe(true);
  });

  it('trims the message and refuses an empty one', () => {
    expect(moderate('  hi  ')).toEqual({ ok: true, text: 'hi' });
    expect(moderate('   ').ok).toBe(false);
  });

  it('holds back phone numbers and email addresses', () => {
    expect(moderate('call me on +256 772 123 456')).toEqual({ ok: false, reason: 'contact' });
    expect(moderate('0772123456')).toEqual({ ok: false, reason: 'contact' });
    expect(moderate('mail me at amina@example.com')).toEqual({ ok: false, reason: 'contact' });
  });

  it('sends links to Shared Resources instead of the chat', () => {
    expect(moderate('look at https://example.com/x')).toEqual({ ok: false, reason: 'link' });
    expect(moderate('see www.answers.co')).toEqual({ ok: false, reason: 'link' });
  });

  it('blocks unkind words, whatever the case', () => {
    expect(moderate('you are so STUPID')).toEqual({ ok: false, reason: 'unkind' });
    expect(moderate('Shut up')).toEqual({ ok: false, reason: 'unkind' });
  });

  it('agrees with the server on every shared case, arithmetic included', () => {
    for (const c of messageCases) {
      const result = moderate(c.text);
      expect([c.text, result.ok ? '' : result.reason]).toEqual([c.text, c.held]);
    }
  });

  it('refuses messages that are too long', () => {
    expect(moderate('a'.repeat(MAX_MESSAGE + 1))).toEqual({ ok: false, reason: 'long' });
  });
});

describe('rankMembers', () => {
  const people = [
    { id: 'a', name: 'Aisha', scores: { week: 12, month: 40 } },
    { id: 'd', name: 'Daniel', scores: { week: 18, month: 35 } },
    { id: 'g', name: 'Grace', scores: { week: 28, month: 51 } },
    { id: 'j', name: 'James', scores: { week: 12, month: 44 } },
  ];

  it('orders by the period score, and members with the same score share a place', () => {
    expect(rankMembers(people, 'week').map((r) => [r.rank, r.id, r.score])).toEqual([
      [1, 'g', 28],
      [2, 'd', 18],
      [3, 'a', 12],
      [3, 'j', 12],
    ]);
  });

  it('gives the member after a tie the place they would have had without it', () => {
    const tied = [...people, { id: 'z', name: 'Zed', scores: { week: 3, month: 1 } }];
    expect(rankMembers(tied, 'week').at(-1)).toMatchObject({ id: 'z', rank: 5 });
  });

  it('gives no place to a member who has solved nothing', () => {
    const none = people.map((p) => ({ ...p, scores: { week: 0, month: 0 } }));
    expect(rankMembers(none, 'week').map((r) => r.rank)).toEqual([null, null, null, null]);
  });

  it('reorders for the month', () => {
    expect(rankMembers(people, 'month').map((r) => r.id)).toEqual(['g', 'j', 'a', 'd']);
  });
});

describe('onTheBoard', () => {
  it('leaves off the mates who switched the squad leaderboard off', () => {
    const people = [{ id: 'a' }, { id: 'd' }, { id: 'g' }];
    expect(onTheBoard(people, ['d']).map((p) => p.id)).toEqual(['a', 'g']);
    expect(onTheBoard(people, undefined)).toEqual(people);
  });
});
