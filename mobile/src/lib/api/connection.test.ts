import { NO_CONNECTION, overConnection } from './connection';

/**
 * What someone reads when Maple cannot be reached. A browser says "Failed to fetch" and the phone apps "fetch failed:
 * Could not connect to the server.", and pages show an error's message as it stands.
 */
describe('a request that cannot reach Maple', () => {
  it.each(['Failed to fetch', 'fetch failed: Could not connect to the server.', 'Load failed'])('says so in plain words in place of "%s"', async (raw) => {
    const cause = new TypeError(raw);
    const failed = await overConnection(async () => Promise.reject(cause)).catch((e: Error) => e);
    expect(failed).toMatchObject({ message: NO_CONNECTION, cause });
  });

  it('leaves alone a request the page itself called off', async () => {
    const off = Object.assign(new Error('Aborted'), { name: 'AbortError' });
    await expect(overConnection(async () => Promise.reject(off))).rejects.toBe(off);
    const controller = new AbortController();
    controller.abort();
    const native = new Error('fetch failed: cancelled');
    await expect(overConnection(async () => Promise.reject(native), controller.signal)).rejects.toBe(native);
  });

  it('gives back whatever Maple answered, refusals too', async () => {
    const answer = { status: 500 } as Response;
    await expect(overConnection(async () => answer)).resolves.toBe(answer);
  });
});
