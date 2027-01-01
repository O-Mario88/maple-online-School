/** After a teacher sends a library item, the page goes to the message that says so (Android, 1 January 2027). */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { useContext } from 'react';
import { Text } from 'react-native';

import LibraryReviewScreen from '@/app/(app)/library-review';
import { ScrollHost } from '@/components/shell/bring-into-view';

import { LibraryStaff } from './LibraryStaff';

const mockWho = jest.fn();
const mockAdd = jest.fn();
let mockRealStaff = true;
jest.mock('@/components/shell/bring-into-view', () => ({
  ...jest.requireActual('@/components/shell/bring-into-view'),
  useNextInSight: (...a: unknown[]) => {
    mockWho(...a);
    return { current: null };
  },
}));
jest.mock('@/lib/auth/auth-context', () => ({
  ...jest.requireActual('@/lib/auth/auth-context'),
  useMe: () => ({ data: { id: 1, role: 'teacher', memberships: [], children: [] }, isPending: false, error: null }),
}));
jest.mock('@/lib/library/queries', () => {
  const idle = () => ({ submit: jest.fn(), mutateAsync: jest.fn(), busy: false, isPending: false, error: null });
  return {
    ...jest.requireActual('@/lib/library/queries'),
    useAddItem: () => ({ ...idle(), submit: mockAdd }),
    useReviseItem: idle,
    useShareWithClass: idle,
    useUploadThumbnail: idle,
    useLibrary: () => ({ data: [] }),
    useReviewQueue: () => ({ data: undefined }),
  };
});
jest.mock('@/lib/curriculum/content-queries', () => ({ useAnswerTask: () => ({ mutateAsync: jest.fn(), isPending: false, error: null }) }));
jest.mock('@/features/teacher/activities/activities-api', () => ({ useTopicOutcomes: () => ({ outcomes: [], loading: false }) }));
jest.mock('@/lib/school/queries', () => ({ useClasses: () => ({ data: [] }) }));
jest.mock('./ContentRequests', () => ({ ContentRequests: () => null }));
jest.mock('./LibraryReview', () => ({ LibraryReview: () => null }));
jest.mock('./LibraryStaff', () => {
  const real = jest.requireActual('./LibraryStaff');
  return { LibraryStaff: (p: object) => (mockRealStaff ? <real.LibraryStaff {...p} /> : <mockProbe.Probe />) };
});

const mockProbe = {
  Probe: () => {
    const host = useContext(ScrollHost);
    return <Text>{host ? 'has the scroll' : 'no scroll'}</Text>;
  },
};

it('goes to the message once the item is sent, and again once it is laid out', async () => {
  mockRealStaff = true;
  mockAdd.mockResolvedValue({ status: 'done', value: { id: 'a', title: 'Profit and loss', visibility_scope: 'private', review_status: 'not_required' } });
  await render(<LibraryStaff choices={[]} />);
  expect(mockWho).toHaveBeenLastCalledWith(null, false, false);
  await fireEvent.changeText(screen.getByLabelText('Title'), 'Profit and loss');
  await fireEvent.changeText(screen.getByLabelText('Web address'), 'https://example.org/a');
  await fireEvent.press(screen.getByRole('button', { name: /^(Add|Save)/ }));
  const said = await screen.findByText(/Profit and loss/);
  expect(mockWho).toHaveBeenLastCalledWith(expect.stringContaining('Profit and loss'), false, true);
  await fireEvent(said, 'layout', { nativeEvent: {} });
  expect(mockWho).toHaveBeenLastCalledWith(expect.stringContaining('Profit and loss'), true, true);
});

it('gives the page’s scroll to what is on it', async () => {
  mockRealStaff = false;
  await render(<LibraryReviewScreen />);
  expect(screen.getByText('has the scroll')).toBeTruthy();
});
