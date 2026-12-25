import { fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { useCurrentChild } from '@/features/portal/PortalFrame';

import { useSavedChild } from './frame-api';

const mockState: { learner?: string } = {};
const mockSave = jest.fn((..._args: unknown[]) => Promise.resolve('stale'));

jest.mock('expo-router', () => ({ useGlobalSearchParams: () => ({ learner: mockState.learner }), usePathname: () => '/', router: {} }));
jest.mock('@/lib/mock', () => ({ mockApi: () => false, mockData: () => null }));
jest.mock('@/lib/navigation-prefs-api', () => ({ PARENT_SIDEBAR_SCOPE: 'parent', saveContextSidebar: (...args: unknown[]) => mockSave(...args) }));
jest.mock('./parent-menu', () => {
  const answer = { data: { collapsed: false, revision: 1, parent_context: { child: 'grace' } }, isError: false };
  return { PARENT_MENU_KEY: ['menu'], useParentMenu: () => answer };
});
jest.mock('@tanstack/react-query', () => {
  const client = { setQueryData: jest.fn(), invalidateQueries: jest.fn(() => Promise.resolve()) };
  const children = [{ id: 'daniel', student_user_id: 41, name: 'Daniel' }, { id: 'grace', student_user_id: 42, name: 'Grace' }];
  return { ...jest.requireActual<object>('@tanstack/react-query'), useQuery: () => ({ data: { me: { name: 'M' }, children } }), useQueryClient: () => client };
});

function Shown() {
  useSavedChild(true);
  const [child, setChild] = useCurrentChild();
  return <Text onPress={() => setChild('grace')}>{`Showing ${child}`}</Text>;
}

describe('the child a parent page opens on', () => {
  it('is the child a notification is about, over the one saved, and the parent can still switch', async () => {
    mockState.learner = '41';
    await render(<Shown />);
    expect(screen.getByText('Showing daniel')).toBeTruthy();
    await fireEvent.press(screen.getByText('Showing daniel'));
    expect(screen.getByText('Showing grace')).toBeTruthy();
  });

  it("is the saved child when the link names nobody of the parent's", async () => {
    mockState.learner = '999';
    await render(<Shown />);
    expect(screen.getByText('Showing grace')).toBeTruthy();
  });
});
