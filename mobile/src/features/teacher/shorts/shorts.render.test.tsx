/** The real Shorts creator is its design on the API: the same rows (no status tag on a suggested moment) and the same words. */
import { fireEvent, render, screen } from '@testing-library/react-native';

const mockMutate = jest.fn((_body: unknown, opts: { onSuccess: () => void }) => opts.onSuccess());
jest.mock('@/features/teacher/records-api', () => ({
  useTeacherShorts: () => ({
    data: { clips: [{ id: 'c1', title: 'The elimination trick', subject: 'Mathematics · S3 Algebra and Functions', source: 'Live: Simultaneous equations (28 Oct)', moment: '12:40 – 13:38', status: 'suggested' }] },
    isPending: false,
    isError: false,
    error: null,
  }),
  usePublishTeacherShort: () => ({ mutate: mockMutate, isPending: false }),
}));
jest.mock('@/lib/mock', () => ({ mockData: () => null }));

// eslint-disable-next-line import/first -- the route must load after the mocks above
import ShortsCreatorScreen from '@/app/(app)/teach/shorts';

describe('the real Shorts creator', () => {
  it('draws the moments as the design does and publishes the picked one', async () => {
    await render(<ShortsCreatorScreen />);
    expect(screen.getByText('The elimination trick')).toBeTruthy();
    expect(screen.queryByText('suggested')).toBeNull();
    await fireEvent.press(screen.getByText('The elimination trick'));
    await fireEvent.press(screen.getByText('Publish to Shorts'));
    expect(mockMutate).toHaveBeenCalledWith(expect.objectContaining({ clip_ref: 'c1', title: 'The elimination trick' }), expect.anything());
    expect(await screen.findByText('Short sent for review')).toBeTruthy();
  });
});
