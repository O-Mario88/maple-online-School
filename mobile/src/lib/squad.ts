/**
 * Study squad rules: the safety check every chat message passes before it is posted
 * (squads are for children, so no contact details, outside links or unkind words),
 * and the leaderboard order.
 */

export const MAX_MESSAGE = 500;

/** What a learner is told when their report was kept but the squad has nobody who is told of it. */
export const REPORT_REACHED_NOBODY = 'Your report is saved. This squad has no teacher looking after it yet, so tell a teacher or a parent too.';
/** Fewer digits than this in a run is maths or a date, not a phone number. */
const PHONE_DIGITS = 9;

export type ModerationReason = 'empty' | 'long' | 'contact' | 'link' | 'unkind';
export type Moderation = { ok: true; text: string } | { ok: false; reason: ModerationReason };

/** What the learner is told when a message is held back. */
export const MODERATION_HELP: Readonly<Record<ModerationReason, string>> = {
  empty: 'Type a message first.',
  long: `Keep messages under ${MAX_MESSAGE} characters.`,
  contact: 'Phone numbers and email addresses are hidden to keep everyone safe.',
  link: 'Share links through Shared Resources so a teacher can check them first.',
  unkind: 'Please keep it kind. Squad chat is moderated.',
};

const EMAIL = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i;
const PHONE_RUN = /\+?\d[\d\s().-]{6,}\d/g;
const LINK = /(https?:\/\/|www\.)\S+|\b[a-z0-9-]+\.(com|org|net|co|ug|io|me|ly)(\/\S*)?\b/i;
const UNKIND = /\b(stupid|idiot|dumb|loser|ugly|shut up|hate you)\b/i;

/** A hyphen with space on both sides is a subtraction, unless the run starts the way a phone number does. */
const SUBTRACTION = /\s+-\s+/;
const PHONE_START = /^\(?(\+|0\d)/;
/** A decimal such as 3.14159265 or 0.03125 is a number, however many digits follow the point. */
const DECIMAL = /^(0|[1-9]\d{0,2})\.\d+$/;

/**
 * Whether a run of digits and separators is a phone number and not arithmetic. Each side of a subtraction is
 * judged on its own, and a decimal is never one; a run that starts with + or a zero and a digit is judged whole,
 * since a sum does not start that way. The server's copy is api/internal/safety/safety.go.
 */
function looksLikePhone(run: string): boolean {
  const whole = run.trim();
  const pieces = PHONE_START.test(whole) ? [whole] : whole.split(SUBTRACTION);
  return pieces.some((piece) => {
    const bare = piece.replace(/^[\s()]+|[\s()]+$/g, '');
    return !DECIMAL.test(bare) && bare.replace(/\D/g, '').length >= PHONE_DIGITS;
  });
}

/** Checks a chat message before it is posted. */
export function moderate(raw: string): Moderation {
  const text = raw.trim();
  if (text === '') return { ok: false, reason: 'empty' };
  if (text.length > MAX_MESSAGE) return { ok: false, reason: 'long' };
  const phone = (text.match(PHONE_RUN) ?? []).some(looksLikePhone);
  if (phone || EMAIL.test(text)) return { ok: false, reason: 'contact' };
  if (LINK.test(text)) return { ok: false, reason: 'link' };
  if (UNKIND.test(text)) return { ok: false, reason: 'unkind' };
  return { ok: true, text };
}

export type Period = 'week' | 'month';

/**
 * Members ordered by their score for the period (ties by name). The same score is the same place, and a member who has
 * solved nothing yet has none: the order of names is not an order of merit.
 */
export function rankMembers<T extends { name: string; scores: Readonly<Record<Period, number>> }>(members: readonly T[], period: Period): (T & { rank: number | null; score: number })[] {
  const scoreOf = (m: T) => m.scores[period];
  return [...members]
    .sort((a, b) => scoreOf(b) - scoreOf(a) || a.name.localeCompare(b.name))
    .map((m) => ({ ...m, rank: scoreOf(m) > 0 ? 1 + members.filter((other) => scoreOf(other) > scoreOf(m)).length : null, score: scoreOf(m) }));
}

/** The members the leaderboard shows: everyone but the mates who switched "Show me on squad leaderboards" off. */
export function onTheBoard<T extends { id: string }>(members: readonly T[], offBoard: readonly string[] | undefined): readonly T[] {
  return offBoard?.length ? members.filter((m) => !offBoard.includes(m.id)) : members;
}
