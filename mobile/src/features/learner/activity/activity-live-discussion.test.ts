/**
 * The Discussion tab on the Go API's answer (Edwin's design of 24 Dec 2026): the squad's discussion of the
 * activity as the server sends it to this learner becomes the shape the page draws. Whether it is open is the
 * server's decision; nothing here opens what the server closed, and nothing is drawn that has no source.
 */
import type { ActivityDiscussion, ActivityDiscussionMessage, LearnerActivity } from '@/features/learner/subjects/activity';

import { discussionOf, messageBody, messageTime } from './activity-live-discussion';

const BASE = 'http://api.test';
const NOW = new Date(2026, 11, 24, 16, 0);
const at = (day: number, hour: number, minute: number) => new Date(2026, 11, day, hour, minute).toISOString();

const squad = (closed = '') => ({ slug: 's1-maths', name: 'Business Arithmetic', members: 5, faces: ['/api/v1/site/assets/course/face-1.png'], discussion_closed: closed });
const page = (over: { squad?: LearnerActivity['squad']; id?: number; second?: boolean; submissions?: number; secondIn?: boolean } = {}) => ({
  activity: { id: over.id ?? 31, has_second_part: over.second ?? true },
  attempt: over.submissions === undefined ? null : { submissions: over.submissions, second_handed_in_at: over.secondIn ? at(24, 14, 0) : null },
  squad: over.squad === undefined ? squad() : over.squad,
});
const message = (over: Partial<ActivityDiscussionMessage> = {}): ActivityDiscussionMessage => ({
  id: 1, author: 'Amina N.', photo: '/api/v1/site/assets/course/face-2.png', teacher: false, mine: false, sent_at: at(24, 15, 12), text: 'I’d switch to maize.', replies: [], ...over,
});
const talk = (over: Partial<ActivityDiscussion> = {}): ActivityDiscussion => ({ squad: squad(), closed: '', write_closed: '', pinned: null, messages: [], members: [], ...over });

describe('the squad’s discussion of an activity, as the page draws it', () => {
  it('has none for a learner with no squad in the class', () => {
    expect(discussionOf('class-49', page({ squad: null }), null, BASE, NOW)).toBeNull();
  });

  it('is closed in the server’s words, and asks for nothing more, while the server keeps it closed', () => {
    const drawn = discussionOf('class-49', page({ squad: squad('Discussion opens after submission') }), null, BASE, NOW);

    expect(drawn).toEqual({ closed: 'Discussion opens after submission', writeClosed: '', waiting: null, online: 0, pinned: null, messages: [], members: [], live: null, resources: [], nextStep: '' });
  });

  it('follows the discussion’s own read where it says closed, though the page was read while it was open', () => {
    const drawn = discussionOf('class-49', page(), talk({ closed: 'Discussion opens after submission' }), BASE, NOW);

    expect(drawn?.closed).toBe('Discussion opens after submission');
    expect(drawn?.messages).toEqual([]);
  });

  it('draws the pinned question, the thread with its replies and the members, with pictures from the API', () => {
    const drawn = discussionOf(
      'class-49',
      page({ submissions: 1, secondIn: true }),
      talk({
        pinned: message({ id: 7, author: 'Mr Daniel Kato', photo: '/api/v1/media/kato/?sig=1', teacher: true, text: 'Would you change your recommendation? Why?' }),
        messages: [
          message({ replies: [message({ id: 3, author: 'Joel K.', photo: '', text: 'How did you get 45,000?', sent_at: at(24, 15, 14) })] }),
          message({ id: 4, author: 'Mr Daniel Kato', photo: '/api/v1/media/kato/?sig=1', teacher: true, text: 'Good reasoning.', sent_at: at(24, 15, 18) }),
        ],
        members: [{ name: 'Amina N.', photo: '/api/v1/site/assets/course/face-2.png' }, { name: 'Joel K.', photo: '' }],
      }),
      BASE,
      NOW,
    );

    expect(drawn?.closed).toBe('');
    expect(drawn?.pinned).toEqual({ by: 'Mr Daniel Kato', face: { uri: `${BASE}/api/v1/media/kato/?sig=1` }, text: 'Would you change your recommendation? Why?' });
    expect(drawn?.messages).toEqual([
      {
        id: 1, author: 'Amina N.', face: { uri: `${BASE}/api/v1/site/assets/course/face-2.png` }, teacher: false, time: '3:12 PM', text: 'I’d switch to maize.', file: null,
        replies: [{ id: 3, author: 'Joel K.', face: null, teacher: false, time: '3:14 PM', text: 'How did you get 45,000?', file: null, replies: [] }],
      },
      { id: 4, author: 'Mr Daniel Kato', face: { uri: `${BASE}/api/v1/media/kato/?sig=1` }, teacher: true, time: '3:18 PM', text: 'Good reasoning.', file: null, replies: [] },
    ]);
    // Who is online has no source (only teachers report presence), so nobody is said to be online or away.
    expect(drawn?.online).toBe(0);
    expect(drawn?.members).toEqual([
      { name: 'Amina N.', face: { uri: `${BASE}/api/v1/site/assets/course/face-2.png` }, online: null },
      { name: 'Joel K.', face: null, online: null },
    ]);
  });

  it('shares the activity’s own brief and nothing that has no source: no live session', () => {
    const drawn = discussionOf('class-49', page({ id: 31 }), talk(), BASE, NOW);

    expect(drawn?.live).toBeNull();
    expect(drawn?.resources).toEqual([{ icon: 'doc', title: 'Activity brief', href: '/learn/assignments/activity/class-49/31?tab=activity' }]);
  });

  it('asks for a summary of what changed the learner’s thinking only once everything is handed in', () => {
    const next = 'Summarise one idea that changed your thinking.';

    expect(discussionOf('class-49', page(), talk(), BASE, NOW)?.nextStep).toBe('');
    expect(discussionOf('class-49', page({ submissions: 1 }), talk(), BASE, NOW)?.nextStep).toBe('');
    expect(discussionOf('class-49', page({ submissions: 1, secondIn: true }), talk(), BASE, NOW)?.nextStep).toBe(next);
    expect(discussionOf('class-49', page({ submissions: 1, second: false }), talk(), BASE, NOW)?.nextStep).toBe(next);
  });

  it('says why the learner may read but not write, and asks for no summary they could not send', () => {
    const why = 'Squad chat is not open yet. It opens when your teacher can look after it.';
    const drawn = discussionOf('class-49', page({ submissions: 1, secondIn: true }), talk({ write_closed: why }), BASE, NOW);

    expect(drawn?.writeClosed).toBe(why);
    expect(drawn?.nextStep).toBe('');
  });
});

describe('when a message was sent', () => {
  it('is the time alone for a message of today', () => {
    expect(messageTime(at(24, 15, 12), NOW)).toBe('3:12 PM');
    expect(messageTime(at(24, 0, 5), NOW)).toBe('12:05 AM');
    expect(messageTime(at(24, 12, 0), NOW)).toBe('12:00 PM');
  });

  it('names the day for an earlier one', () => {
    expect(messageTime(at(23, 9, 30), NOW)).toBe('23 Dec, 9:30 AM');
    expect(messageTime(new Date(2025, 11, 24, 9, 30).toISOString(), NOW)).toBe('24 Dec 2025, 9:30 AM');
  });

  it('is nothing for a time that cannot be read', () => {
    expect(messageTime('', NOW)).toBe('');
  });
});

describe('what a message sends', () => {
  it('sends the words and the message it answers', () => {
    expect(messageBody('  Same here.  ', 3)).toEqual({ text: 'Same here.', reply_to: 3 });
    expect(messageBody('To everyone', null)).toEqual({ text: 'To everyone', reply_to: null });
  });
});
