/**
 * The squad's discussion of an activity, from the Go API's answer to the shape the Discussion tab draws. Whether
 * it is open to the learner, and what of it they are sent, is the server's decision on every request; this only
 * redraws the answer. Where the API has no source yet (who is online, a live session, a file on a message) nothing
 * is drawn, so the page never shows a member as away or a session that does not exist.
 */
import type { Picture } from '@/components/picture';
import type { ActivityDiscussion, ActivityDiscussionMessage, LearnerActivity } from '@/features/learner/subjects/activity';

import { activityPageHref, type Discussion, type Message } from './activity-page';

type Pic = (path: string) => Picture | null;

/** What the page asks of a learner who has handed everything in and may write: the mockup's own words. */
export const NEXT_STEP = 'Summarise one idea that changed your thinking.';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

/** When a message was sent, in the device's time: the time alone for today, with the day for an earlier one. */
export function messageTime(sent: string, now: Date): string {
  const at = new Date(sent);
  if (!sent || Number.isNaN(at.getTime())) return '';
  const hour = at.getHours() % 12 || 12;
  const time = `${hour}:${String(at.getMinutes()).padStart(2, '0')} ${at.getHours() < 12 ? 'AM' : 'PM'}`;
  if (at.getFullYear() === now.getFullYear() && at.getMonth() === now.getMonth() && at.getDate() === now.getDate()) return time;
  const day = `${at.getDate()} ${MONTHS[at.getMonth()]}`;
  return at.getFullYear() === now.getFullYear() ? `${day}, ${time}` : `${day} ${at.getFullYear()}, ${time}`;
}

/** What a message sends: its words, and the message it answers. */
export function messageBody(text: string, replyTo: number | null): { text: string; reply_to: number | null } {
  return { text: text.trim(), reply_to: replyTo };
}

const messageOf = (m: ActivityDiscussionMessage, pic: Pic, now: Date): Message => ({
  id: m.id,
  author: m.author,
  face: pic(m.photo),
  teacher: m.teacher,
  time: messageTime(m.sent_at, now),
  text: m.text,
  file: null,
  replies: m.replies.map((r) => messageOf(r, pic, now)),
});

const closed = (why: string): Discussion => ({ closed: why, writeClosed: '', waiting: null, online: 0, pinned: null, messages: [], members: [], live: null, resources: [], nextStep: '' });

type Page = {
  readonly activity: Pick<LearnerActivity['activity'], 'id' | 'has_second_part'>;
  readonly attempt: Pick<NonNullable<LearnerActivity['attempt']>, 'submissions' | 'second_handed_in_at'> | null;
  readonly squad: LearnerActivity['squad'];
};

/**
 * The discussion as the page draws it. talk is the discussion's own read, asked for only while the page says the
 * discussion is open to the learner; pictures are served from base.
 */
export function discussionOf(key: string, api: Page, talk: ActivityDiscussion | null, base: string, now: Date): Discussion | null {
  if (!api.squad) return null;
  const pic: Pic = (path) => (path ? { uri: `${base}${path}` } : null);
  const why = talk ? talk.closed : api.squad.discussion_closed;
  if (why) return closed(why);
  const allIn = (api.attempt?.submissions ?? 0) >= 1 && (!api.activity.has_second_part || Boolean(api.attempt?.second_handed_in_at));
  const writeClosed = talk?.write_closed ?? '';
  return {
    closed: '',
    writeClosed,
    waiting: null,
    online: 0,
    pinned: talk?.pinned ? { by: talk.pinned.author, face: pic(talk.pinned.photo), text: talk.pinned.text } : null,
    messages: (talk?.messages ?? []).map((m) => messageOf(m, pic, now)),
    members: (talk?.members ?? []).map((m) => ({ name: m.name, face: pic(m.photo), online: null })),
    live: null,
    resources: [{ icon: 'doc', title: 'Activity brief', href: `${activityPageHref(key, api.activity.id)}?tab=activity` }],
    nextStep: allIn && !writeClosed ? NEXT_STEP : '',
  };
}

/**
 * An open discussion that is not read yet, or could not be read: said in place of the thread, so it is never drawn
 * as one nobody has written in. The work beside it stays on the page.
 */
export function waitingFor(talk: Discussion, text: string, retry: (() => void) | null): Discussion {
  return { ...talk, waiting: { text, retry } };
}
