import { prospectusEditor as sample } from '@/mock/prospectus-editor';

import { createDraft, type DraftCalls, Refused, type SaveState } from './draft';
import type { Content, ContentToSend, ProspectusEditorInput } from './prospectusEditor';

const tagline = (text: string) => (c: Content): Content => ({ ...c, tagline: text });
const staff = (n: number) => (c: Content): Content => ({ ...c, staff: n });

/** An API that keeps what it is sent, refusing an old revision as the real one does. */
function api() {
  let stored: ProspectusEditorInput = sample;
  const puts: { revision: number; content: ContentToSend }[] = [];
  const seen: { doc: ProspectusEditorInput; state: SaveState }[] = [];
  let failing = false;
  const calls: DraftCalls = {
    put: async (revision, content) => {
      puts.push({ revision, content });
      await Promise.resolve();
      if (failing) throw new Error('No connection.');
      if (revision !== stored.revision) throw new Refused(409, 'Someone else changed the prospectus.');
      stored = { ...stored, revision: revision + 1, changed: true, content: { ...stored.content, tagline: content.tagline, staff: content.staff } };
      return stored;
    },
    load: () => Promise.resolve(stored),
    changed: (doc, state) => seen.push({ doc, state }),
  };
  return { calls, puts, seen, last: () => seen[seen.length - 1], fail: (on: boolean) => (failing = on), elsewhere: () => (stored = { ...stored, revision: stored.revision + 1, content: { ...stored.content, tagline: 'Theirs' } }) };
}

describe('the prospectus draft', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('sends changes one after another, each on the newest revision', async () => {
    const a = api();
    const draft = createDraft(sample, a.calls);
    await Promise.all([draft.edit(tagline('One')), draft.edit(staff(90))]);
    expect(a.puts.map((p) => p.revision)).toEqual([0, 1]);
    expect(a.puts[1].content).toMatchObject({ tagline: 'One', staff: 90 });
    expect(a.last().state).toBe('saved');
  });

  it('saves typing once it pauses, not at every key', async () => {
    const a = api();
    const draft = createDraft(sample, a.calls);
    draft.type(tagline('A'));
    draft.type(tagline('AB'));
    expect(a.last().doc.content.tagline).toBe('AB');
    expect(a.puts).toHaveLength(0);
    jest.runAllTimers();
    await draft.flush();
    expect(a.puts.map((p) => p.content.tagline)).toEqual(['AB']);
  });

  it('keeps what is typed while an earlier save is on its way', async () => {
    const a = api();
    const draft = createDraft(sample, a.calls);
    const saving = draft.edit(staff(90));
    await Promise.resolve();
    draft.type(tagline('Typed meanwhile'));
    await saving;
    expect(a.last().doc.content).toMatchObject({ staff: 90, tagline: 'Typed meanwhile' });
    await draft.flush();
    expect(a.puts).toHaveLength(2);
  });

  it('keeps typing that could not be saved, and sends it again', async () => {
    const a = api();
    const draft = createDraft(sample, a.calls);
    a.fail(true);
    draft.type(tagline('Kept'));
    expect(await draft.flush()).toBe('No connection.');
    expect(a.last()).toMatchObject({ state: 'failed', doc: { content: { tagline: 'Kept' } } });
    a.fail(false);
    expect(await draft.flush()).toBe('');
    expect(a.last()).toMatchObject({ state: 'saved', doc: { content: { tagline: 'Kept' } } });
  });

  it('shows someone else’s version when they saved first', async () => {
    const a = api();
    const draft = createDraft(sample, a.calls);
    a.elsewhere();
    expect(await draft.edit(staff(90))).toMatch(/Someone else/);
    expect(a.last().doc.content.tagline).toBe('Theirs');
    expect(await draft.edit(staff(90))).toBe('');
  });
});
