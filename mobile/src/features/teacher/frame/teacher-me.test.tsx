/** The teacher frame's header on real builds: the signed-in teacher's name, account photo and unread count. */
import { renderHook } from '@testing-library/react-native';

let mockPhoto: string | null = '/media/accounts/sarah.jpg';

jest.mock('@/lib/api/client', () => ({ API_URL: 'https://api.maple.test' }));
jest.mock('@/lib/auth/auth-context', () => ({
  useMe: () => ({ data: { full_name: 'Sarah N.', photo_url: mockPhoto } }),
}));
jest.mock('@/lib/inbox/queries', () => ({ useUnreadCount: () => ({ data: 5 }) }));

// eslint-disable-next-line import/first -- the hook must load after the mocks above
import { useTeacherMe } from './teacher-me';

describe('useTeacherMe', () => {
  it("shows the teacher's account photo, name and unread alerts", async () => {
    mockPhoto = '/media/accounts/sarah.jpg';
    const { result } = await renderHook(() => useTeacherMe());
    expect(result.current).toEqual({ name: 'Sarah N.', avatar: { uri: 'https://api.maple.test/media/accounts/sarah.jpg' }, notifications: 5, mode: 'Teacher Mode' });
  });

  it('leaves the photo out for a teacher without one, so the chip shows their initials', async () => {
    mockPhoto = null;
    const { result } = await renderHook(() => useTeacherMe());
    expect(result.current.avatar).toBeUndefined();
  });
});
