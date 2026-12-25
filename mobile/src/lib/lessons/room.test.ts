import { api } from '@/lib/api/client';

import { liveSessionOf, recordRoomOpened } from './room';

jest.mock('@/lib/api/client', () => ({ api: { POST: jest.fn() } }));

const post = api.POST as jest.Mock;

describe('a teacher opening their own room', () => {
  beforeEach(() => post.mockReset());

  it('tells Maple the teacher came, without waiting for the answer', () => {
    post.mockReturnValue(new Promise(() => undefined));
    recordRoomOpened(12);
    expect(post).toHaveBeenCalledWith('/api/v1/live-sessions/live-session/{id}/join/', { params: { path: { id: 12 } } });
  });

  it('says nothing for a room that is not a live lesson', () => {
    recordRoomOpened(null);
    expect(post).not.toHaveBeenCalled();
  });

  it('never stops the room opening when the record fails', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    post.mockRejectedValue(new Error('offline'));
    recordRoomOpened(12);
    await Promise.resolve();
    await Promise.resolve();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('reads the live lesson out of a calendar event’s id', () => {
    expect(liveSessionOf('live_session:12')).toBe(12);
    expect(liveSessionOf('tutoring:7')).toBeNull();
    expect(liveSessionOf('live_session:x')).toBeNull();
  });
});
