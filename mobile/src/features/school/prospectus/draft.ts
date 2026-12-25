/**
 * The prospectus being edited, saved as it changes: one save at a time, each on the revision the last one made, so
 * no change undoes another. Typing is drawn at once and saved when it pauses.
 */
import { type Content, type ContentToSend, type ProspectusEditorInput, toSend } from './prospectusEditor';

export type Edit = (c: Content) => Content;
export type SaveState = 'saved' | 'saving' | 'failed';

/** The API's refusal, in its own words. */
export class Refused extends Error {
  constructor(
    readonly status: number,
    detail: string,
  ) {
    super(detail);
  }
}

export interface DraftCalls {
  put: (revision: number, content: ContentToSend) => Promise<ProspectusEditorInput>;
  load: () => Promise<ProspectusEditorInput>;
  changed: (doc: ProspectusEditorInput, state: SaveState) => void;
}

export interface Draft {
  /** Saves a change now: nothing when it went through, or why it didn't. */
  edit: (change: Edit) => Promise<string>;
  /** Draws a change now and saves it once the typing pauses. */
  type: (change: Edit) => void;
  /** Saves anything typed and not saved yet, after the saves on their way. */
  flush: () => Promise<string>;
  /** Draws the prospectus as the API now has it. */
  reload: () => Promise<void>;
}

const PAUSE_MS = 900;
const CONFLICT = 409;
const same: Edit = (c) => c;

export function createDraft(first: ProspectusEditorInput, calls: DraftCalls): Draft {
  let doc = first;
  let typed = false;
  /** Saves asked for and not begun; each takes everything typed by then. */
  let waiting = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let last: Promise<string> = Promise.resolve('');

  /** The API's answer, with the words typed since it was asked. */
  const adopt = (next: ProspectusEditorInput) => {
    const { name, tagline, about } = doc.content;
    doc = typed ? { ...next, content: { ...next.content, name, tagline, about } } : next;
  };
  const send = async (change: Edit): Promise<string> => {
    waiting -= 1;
    const words = typed;
    typed = false;
    calls.changed(doc, 'saving');
    try {
      adopt(await calls.put(doc.revision, toSend(change(doc.content))));
      calls.changed(doc, typed ? 'saving' : 'saved');
      return '';
    } catch (e) {
      typed = typed || words;
      if (e instanceof Refused && e.status === CONFLICT) {
        typed = false;
        doc = await calls.load().catch(() => doc);
      }
      calls.changed(doc, typed ? 'failed' : 'saved');
      return e instanceof Error ? e.message : String(e);
    }
  };
  const edit = (change: Edit) => {
    clearTimeout(timer);
    waiting += 1;
    last = last.then(() => send(change));
    return last;
  };
  const flush = () => (typed && !waiting ? edit(same) : last);
  return {
    edit,
    flush,
    type: (change) => {
      doc = { ...doc, content: change(doc.content) };
      typed = true;
      calls.changed(doc, 'saving');
      clearTimeout(timer);
      timer = setTimeout(() => void flush(), PAUSE_MS);
    },
    reload: async () => {
      adopt(await calls.load());
      calls.changed(doc, typed ? 'saving' : 'saved');
    },
  };
}
