/** Maple Shorts as the learner's tab shows them. */
export interface ShortItem {
  id: string;
  title: string;
  subject: string;
  teacher: string;
  seconds: number;
  likes: number;
  /** Whether the learner likes it, counted in its likes. */
  liked?: boolean;
  /** What its card writes on the chalkboard. */
  board?: string;
  /** Its video; missing while Maple has none. */
  video_url?: string | null;
  /** Whether the learner needs a plan to play it. */
  locked?: boolean;
}

/** Those of a subject ("" for all) with the words in their title, subject or teacher's name. */
export function shortsShown(items: readonly ShortItem[], subject: string, words: string): readonly ShortItem[] {
  const said = words.trim().toLowerCase();
  return items.filter((x) => (!subject || x.subject === subject) && (!said || [x.title, x.subject, x.teacher].some((t) => t.toLowerCase().includes(said))));
}
