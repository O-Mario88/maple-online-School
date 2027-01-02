/**
 * Where someone is in a video, on its way to Maple. Places of one video go one at a time and in order, so an old one
 * never lands on a newer one and going back to an earlier minute is kept. One that doesn't get through is tried again,
 * and again when the connection is back, but only while the same person is still signed in. One sent late says how long
 * it was held, and Maple keeps a newer place from another device instead.
 */
import { onlineManager, type QueryClient } from '@tanstack/react-query';

export interface Place {
  seconds: number;
  finished: boolean;
}

/** kept; refused (Maple won't have it, so asking again is no use); or again (it didn't get there). */
export type Sent = 'kept' | 'refused' | 'again';

/** A place on its way: when it was reached, and whether an earlier try at sending failed while it waited. */
interface Waiting extends Place {
  since: number;
  late: boolean;
}

/** Sends a place; `heldMs` is how long it was held because the connection failed, 0 for one sent in its turn. */
type Send = (place: Place, heldMs: number) => Promise<Sent>;

interface Line {
  waiting: Waiting[];
  sending: boolean;
  tries: number;
  send: Send;
  stillTheirs: () => boolean;
  timer?: ReturnType<typeof setTimeout>;
}

const WAITS_MS = [2_000, 10_000, 30_000, 120_000] as const;
const lines = new Map<string, Line>();
let listening = false;

/** The latest place is the only one that matters, except that reaching the end is never lost. */
function joined(waiting: readonly Waiting[], place: Waiting): Waiting[] {
  return [...waiting.filter((p) => p.finished), place];
}

async function sendAll(key: string, line: Line): Promise<void> {
  if (line.sending) return;
  line.sending = true;
  clearTimeout(line.timer);
  while (line.waiting.length > 0 && line.stillTheirs()) {
    const [place, ...rest] = line.waiting;
    line.waiting = rest;
    const { since, late, ...reached } = place;
    const sent = await line.send(reached, late ? Math.max(0, Date.now() - since) : 0).catch((): Sent => 'again');
    if (sent !== 'again') {
      line.tries = 0;
      continue;
    }
    // A newer place has taken over from this one, unless this one reached the end.
    if (line.waiting.length === 0 || place.finished) line.waiting = [place, ...line.waiting];
    line.waiting = line.waiting.map((p) => ({ ...p, late: true }));
    const wait = WAITS_MS[line.tries];
    line.tries += 1;
    line.sending = false;
    if (wait !== undefined) line.timer = setTimeout(() => void sendAll(key, line), wait);
    return;
  }
  line.sending = false;
  lines.delete(key);
}

function sendEverything(): void {
  for (const [key, line] of lines) {
    line.tries = 0;
    void sendAll(key, line);
  }
}

const personOn = (client: QueryClient) => client.getQueryData<{ id: number }>(['me'])?.id;

/** Keeps the place of whoever is signed in, in the video `video` names. */
export function keepMyPlace(client: QueryClient, video: string, place: Place, send: Send): void {
  const person = personOn(client);
  keepPlace(`${person}.${video}`, place, send, () => personOn(client) === person);
}

/** Keeps a place. `key` names the person and the video; `stillTheirs` says whether that person is still signed in. */
export function keepPlace(key: string, place: Place, send: Send, stillTheirs: () => boolean): void {
  if (!listening) {
    listening = true;
    onlineManager.subscribe((online) => online && sendEverything());
  }
  const line = lines.get(key) ?? { waiting: [], sending: false, tries: 0, send, stillTheirs };
  line.waiting = joined(line.waiting, { ...place, since: Date.now(), late: false });
  line.send = send;
  line.stillTheirs = stillTheirs;
  line.tries = 0;
  lines.set(key, line);
  void sendAll(key, line);
}

/** What a save's answer means for trying it again. */
export function sentFrom(status: number): Sent {
  if (status >= 200 && status < 300) return 'kept';
  return status === 401 || status === 408 || status === 429 || status >= 500 ? 'again' : 'refused';
}
