/** What the app's requests do with no connection: they fail and say so, rather than wait and send themselves later. */
import { MutationObserver, onlineManager, QueryObserver } from '@tanstack/react-query';

import { mapleQueryClient } from './query-client';

const settled = () => new Promise((done) => setTimeout(done, 20));

let client = mapleQueryClient();
beforeEach(() => {
  client = mapleQueryClient();
});
afterEach(() => {
  onlineManager.setOnline(true);
  client.clear();
});

it('fails a save at once with no connection, and never sends it by itself later', async () => {
  onlineManager.setOnline(false);
  const send = jest.fn(async () => {
    throw new Error('Maple could not be reached.');
  });
  await expect(new MutationObserver(client, { mutationFn: send }).mutate()).rejects.toThrow('could not be reached');
  onlineManager.setOnline(true);
  await client.resumePausedMutations();
  expect(send).toHaveBeenCalledTimes(1);
});

it('tells a page opened with no connection, and reads it once the connection is back', async () => {
  onlineManager.setOnline(false);
  client.mount();
  const read = jest.fn(async () => {
    if (!onlineManager.isOnline()) throw new Error('Maple could not be reached.');
    return 'the work';
  });
  const page = new QueryObserver(client, { queryKey: ['work'], queryFn: read, retry: false });
  const leave = page.subscribe(() => undefined);
  await settled();
  expect(page.getCurrentResult()).toMatchObject({ status: 'error', fetchStatus: 'idle' });

  onlineManager.setOnline(true);
  await settled();
  expect(page.getCurrentResult().data).toBe('the work');
  leave();
  client.unmount();
});

it('leaves a page it already has alone while there is no connection', async () => {
  client.setQueryData(['work'], 'the work');
  onlineManager.setOnline(false);
  const read = jest.fn(async () => 'newer');
  const page = new QueryObserver(client, { queryKey: ['work'], queryFn: read });
  const leave = page.subscribe(() => undefined);
  await settled();
  expect(read).not.toHaveBeenCalled();
  expect(page.getCurrentResult()).toMatchObject({ status: 'success', data: 'the work' });
  leave();
});
