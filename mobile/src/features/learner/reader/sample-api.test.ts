import { mock } from '@/mock';

import { forgetSampleReading, sampleLibraryFetch } from './sample-api';

const API = 'http://api.test/api/v1/library';

async function call(path: string, method = 'GET', body?: unknown): Promise<{ status: number; json: unknown } | null> {
  const req = new Request(`${API}${path}`, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { 'Content-Type': 'application/json' } });
  const res = await sampleLibraryFetch(mock, req);
  if (!res) return null;
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : null };
}

const results = (r: { json: unknown } | null) => (r?.json as { results: unknown[] }).results;

beforeEach(forgetSampleReading);

describe('the design build answering the reader for a sample book', () => {
  it('gives the item, the learner’s place and the books beside it', async () => {
    expect((await call('/items/our-environment/'))?.json).toMatchObject({ id: 'our-environment', title: 'Our Environment' });
    expect((await call('/items/our-environment/progress/'))?.json).toMatchObject({ last_position: 2, status: 'in_progress' });
    expect(results(await call('/items/fractions/related/')).length).toBeGreaterThan(0);
  });

  it('leaves every other address, and every real book, to the API', async () => {
    expect(await call('/items/172831d9-6381-4ae0-844e-7e59b04f3359/')).toBeNull();
    expect(await call('/items/')).toBeNull();
    expect(await call('/progress/', 'POST', { item: '172831d9-6381-4ae0-844e-7e59b04f3359', completion: 10, position: 2 })).toBeNull();
    expect(await call('/notes/3f6c/', 'DELETE')).toBeNull();
  });

  it('keeps the place the learner reaches, and how far they got never goes down', async () => {
    expect((await call('/progress/', 'POST', { item: 'our-environment', completion: 90, position: 7 }))?.json).toMatchObject({ completion_percentage: '90.00', last_position: 7 });
    await call('/progress/', 'POST', { item: 'our-environment', completion: 10, position: 3 });
    expect((await call('/items/our-environment/progress/'))?.json).toMatchObject({ completion_percentage: '90.00', last_position: 3, is_completed: false });
    await call('/progress/', 'POST', { item: 'our-environment', completion: 100, position: 9 });
    expect((await call('/items/our-environment/progress/'))?.json).toMatchObject({ is_completed: true, status: 'completed' });
  });

  it('keeps the learner’s notes: written, changed and deleted', async () => {
    const made = await call('/items/our-environment/notes/', 'POST', { page: 2, body: 'Living and non-living things' });
    expect(made?.status).toBe(201);
    const note = made?.json as { id: string };
    expect(results(await call('/items/our-environment/notes/'))).toEqual([expect.objectContaining({ id: note.id, page: 2, body: 'Living and non-living things' })]);
    expect((await call(`/notes/${note.id}/`, 'PATCH', { body: 'Changed' }))?.json).toMatchObject({ body: 'Changed' });
    expect((await call(`/notes/${note.id}/`, 'DELETE'))?.status).toBe(204);
    expect(results(await call('/items/our-environment/notes/'))).toEqual([]);
    expect((await call('/items/our-environment/notes/', 'POST', { page: 2, body: '  ' }))?.status).toBe(400);
  });

  it('keeps bookmarks and highlights', async () => {
    expect((await call('/items/our-environment/bookmarks/4/', 'PUT'))?.status).toBe(200);
    expect(results(await call('/items/our-environment/bookmarks/'))).toEqual([expect.objectContaining({ page: 4 })]);
    expect((await call('/items/our-environment/bookmarks/4/', 'DELETE'))?.status).toBe(204);
    expect(results(await call('/items/our-environment/bookmarks/'))).toEqual([]);

    const rects = [[0.1, 0.2, 0.3, 0.02]];
    const mark = (await call('/items/our-environment/highlights/', 'POST', { page: 2, quote: 'environment', color: 'green', rects }))?.json as { id: string };
    expect(results(await call('/items/our-environment/highlights/'))).toEqual([expect.objectContaining({ id: mark.id, quote: 'environment', color: 'green', rects })]);
    expect((await call(`/highlights/${mark.id}/`, 'DELETE'))?.status).toBe(204);
    expect(results(await call('/items/our-environment/highlights/'))).toEqual([]);
  });
});
