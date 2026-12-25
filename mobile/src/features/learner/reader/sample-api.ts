/**
 * A design build answering the book reader for the sample shelf's books, in the library API's own shapes
 * (openapi/maple.yaml), so the sample books open in the one reader: the item, the learner's place, the books
 * beside it, and the learner's notes, bookmarks and highlights, which are kept for the session. Every other
 * address, and every real book (on the design database), goes to the API. Only design builds call it.
 */
import type { components } from '@/lib/api/schema';
import type { MockData } from '@/mock';

import { isSampleBook, sampleBook, sampleShelf } from './sample-book';

type Progress = components['schemas']['LibraryProgress'];
type Note = components['schemas']['LibraryNote'];
type Bookmark = components['schemas']['LibraryBookmark'];
type Highlight = components['schemas']['LibraryHighlight'];

interface Reading {
  progress: Progress | null;
  notes: readonly Note[];
  bookmarks: readonly Bookmark[];
  highlights: readonly Highlight[];
}

const EMPTY: Reading = { progress: null, notes: [], bookmarks: [], highlights: [] };
const COLORS: readonly string[] = ['yellow', 'green', 'blue'];
const FULL = 100;
const LIBRARY = '/api/v1/library/';

let readings = new Map<string, Reading>();
let made = 0;

/** Forgets what the learner did in the sample books (between tests). */
export function forgetSampleReading(): void {
  readings = new Map();
  made = 0;
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const list = (results: readonly unknown[]) => json({ count: results.length, next: null, previous: null, results });
const noContent = () => new Response(null, { status: 204 });
const invalid = (detail: string) => json({ detail }, 400);
const now = () => new Date().toISOString();
const newId = (kind: string) => `sample-${kind}-${(made += 1)}`;

function reading(item: string): Reading {
  return readings.get(item) ?? EMPTY;
}

function keep(item: string, change: Partial<Reading>): void {
  readings.set(item, { ...reading(item), ...change });
}

async function bodyOf(request: Request): Promise<Record<string, unknown>> {
  const text = await request.clone().text();
  try {
    const parsed: unknown = text ? JSON.parse(text) : {};
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** The answer for a sample book's reader address, or null to send it to the API. */
export async function sampleLibraryFetch(mock: MockData, request: Request): Promise<Response | null> {
  const path = new URL(request.url).pathname;
  if (!path.startsWith(LIBRARY)) return null;
  const rest = path.slice(LIBRARY.length).split('/').filter(Boolean);
  const method = request.method.toUpperCase();
  if (rest[0] === 'items' && rest[1] && isSampleBook(mock, rest[1])) return itemAddress(mock, rest[1], rest.slice(2), method, request);
  if (rest[0] === 'progress' && rest.length === 1 && method === 'POST') return recordProgress(mock, await bodyOf(request));
  if (rest[0] === 'notes' && rest.length === 2) return noteAddress(rest[1], method, request);
  if (rest[0] === 'highlights' && rest.length === 2 && method === 'DELETE') return removeHighlight(rest[1]);
  return null;
}

async function itemAddress(mock: MockData, id: string, rest: readonly string[], method: string, request: Request): Promise<Response | null> {
  const book = sampleBook(mock, id);
  if (!book) return null;
  const [what, page] = rest;
  const r = reading(id);
  if (!what && method === 'GET') return json(book.item);
  if (what === 'progress' && method === 'GET') return json(r.progress ?? book.progress);
  if (what === 'related' && method === 'GET') return list(sampleShelf(mock, id));
  if (what === 'notes' && method === 'GET') return list(r.notes);
  if (what === 'notes' && method === 'POST') return addNote(id, await bodyOf(request));
  if (what === 'bookmarks' && !page && method === 'GET') return list(r.bookmarks);
  if (what === 'bookmarks' && page) return bookmark(id, Number(page), method);
  if (what === 'highlights' && method === 'GET') return list(r.highlights);
  if (what === 'questions' && !page && method === 'GET') return json({ questions: [] });
  if (what === 'highlights' && method === 'POST') return addHighlight(id, await bodyOf(request));
  return null;
}

/** The furthest the learner got stays; the page is where they are now. */
function recordProgress(mock: MockData, body: Record<string, unknown>): Response | null {
  const item = typeof body.item === 'string' ? body.item : '';
  const book = isSampleBook(mock, item) ? sampleBook(mock, item) : null;
  if (!book) return null;
  const was = reading(item).progress ?? book.progress;
  const completion = Math.min(FULL, Math.max(Number(was.completion_percentage), Number(body.completion) || 0));
  const done = completion >= FULL;
  const progress: Progress = {
    ...was,
    view_count: was.view_count + (body.new_visit ? 1 : 0),
    completion_percentage: completion.toFixed(2),
    last_position: Number.isInteger(body.position) ? Number(body.position) : was.last_position,
    is_completed: done,
    status: done ? 'completed' : 'in_progress',
    last_accessed: now(),
    completed_at: done ? (was.completed_at ?? now()) : null,
  };
  keep(item, { progress });
  return json(progress);
}

function addNote(item: string, body: Record<string, unknown>): Response {
  const text = typeof body.body === 'string' ? body.body.trim() : '';
  if (!text || !Number.isInteger(body.page)) return invalid('A note needs its page and some words.');
  const at = now();
  const note: Note = { id: newId('note'), page: Number(body.page), body: text, created_at: at, updated_at: at };
  keep(item, { notes: [...reading(item).notes, note] });
  return json(note, 201);
}

/** Which sample book holds a note or highlight the learner made, if any. */
function holder(find: (r: Reading) => boolean): string | null {
  for (const [item, r] of readings) if (find(r)) return item;
  return null;
}

async function noteAddress(id: string, method: string, request: Request): Promise<Response | null> {
  const item = holder((r) => r.notes.some((n) => n.id === id));
  if (!item) return null;
  const notes = reading(item).notes;
  if (method === 'DELETE') {
    keep(item, { notes: notes.filter((n) => n.id !== id) });
    return noContent();
  }
  if (method !== 'PATCH') return null;
  const text = (await bodyOf(request)).body;
  if (typeof text !== 'string' || !text.trim()) return invalid('A note needs some words.');
  const changed = notes.map((n) => (n.id === id ? { ...n, body: text.trim(), updated_at: now() } : n));
  keep(item, { notes: changed });
  return json(changed.find((n) => n.id === id));
}

function bookmark(item: string, page: number, method: string): Response | null {
  if (!Number.isInteger(page) || page < 1) return invalid('That is not a page.');
  const others = reading(item).bookmarks.filter((b) => b.page !== page);
  if (method === 'DELETE') {
    keep(item, { bookmarks: others });
    return noContent();
  }
  if (method !== 'PUT') return null;
  const mark: Bookmark = reading(item).bookmarks.find((b) => b.page === page) ?? { page, created_at: now() };
  keep(item, { bookmarks: [...others, mark].sort((a, b) => a.page - b.page) });
  return json(mark);
}

function addHighlight(item: string, body: Record<string, unknown>): Response {
  const quote = typeof body.quote === 'string' ? body.quote.trim() : '';
  const color = typeof body.color === 'string' && COLORS.includes(body.color) ? (body.color as Highlight['color']) : null;
  const rects = Array.isArray(body.rects) ? (body.rects as Highlight['rects']) : null;
  if (!quote || !color || !rects?.length || !Number.isInteger(body.page)) return invalid('A highlight needs its page, words, colour and place.');
  const mark: Highlight = { id: newId('mark'), page: Number(body.page), quote, color, rects, created_at: now() };
  keep(item, { highlights: [...reading(item).highlights, mark] });
  return json(mark, 201);
}

function removeHighlight(id: string): Response | null {
  const item = holder((r) => r.highlights.some((h) => h.id === id));
  if (!item) return null;
  keep(item, { highlights: reading(item).highlights.filter((h) => h.id !== id) });
  return noContent();
}
