/**
 * Messages and New Conversation follow the Accounting page, the design standard (Edwin, 23 Dec 2026): the 32 page
 * title on a laptop and 27 on a phone, on the page ground Accounting uses, starting 26 in and 22 down beside a menu
 * and 18 in on a phone. Messages had a 28 title and New Conversation a 20 one, on a darker ground.
 */
import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import NewConversationScreen from '@/app/(app)/messages/new';
import { ShellContext } from '@/components/ui';
import { Maple } from '@/constants/maple';

import { MessagesPage } from './MessagesPage';

jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  useLocalSearchParams: () => ({}),
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
}));

jest.mock('@/lib/auth/auth-context', () => ({
  useMe: () => ({ data: { full_name: 'Sarah N.', children: [], memberships: [{ status: 'active', role: 'teacher' }] } }),
}));

jest.mock('@/lib/messages/marks', () => ({
  useMarks: () => ({ starred: [], archived: [], unread: [], toggleStar: jest.fn(), toggleArchive: jest.fn(), markUnread: jest.fn(), markRead: jest.fn() }),
}));

jest.mock('@/lib/messages/queries', () => ({
  useThreads: () => ({ isPending: false, isError: false, data: [] }),
  useThread: () => ({ isPending: false, isError: false, data: undefined }),
  useRecipients: () => ({ isPending: false, isError: false, data: [{ id: 1, name: 'Daniel Okello', class_name: 'O-Level Mathematics' }] }),
  useContacts: () => ({ isPending: false, isError: false, data: [] }),
  useStartThread: () => ({ busy: false, submit: jest.fn() }),
  useReply: () => ({ busy: false, submit: jest.fn() }),
}));

type Node = { props: Record<string, unknown>; parent: Node | null };

function titleStyle(name: string) {
  return StyleSheet.flatten(screen.getByRole('header', { name }).props.style as never) as Record<string, unknown>;
}

/** The page's box and its ground: the scroll view around the title. */
function pageAround(name: string) {
  let node = screen.getByRole('header', { name }) as unknown as Node | null;
  while (node && !node.props.contentContainerStyle) node = node.parent;
  if (!node) throw new Error('no scroll view around the title');
  return {
    box: StyleSheet.flatten(node.props.contentContainerStyle as never) as Record<string, unknown>,
    ground: StyleSheet.flatten(node.props.style as never) as Record<string, unknown>,
  };
}

const inShell = (wide: boolean, page: React.ReactElement) => (
  <ShellContext.Provider value={{ inShell: true, wide, contentWidth: wide ? 1278 : 390 }}>{page}</ShellContext.Provider>
);

describe.each([
  ['Messages', <MessagesPage key="m" />],
  ['New Conversation', <NewConversationScreen key="n" />],
])('%s', (name, page) => {
  it("has the standard's 32 title on a laptop, 26 in and 22 down on Accounting's ground", async () => {
    await render(inShell(true, page));
    expect(titleStyle(name)).toMatchObject({ fontSize: 32, color: Maple.navy });
    const { box, ground } = pageAround(name);
    expect(box).toMatchObject({ paddingHorizontal: 26, paddingTop: 22 });
    expect(ground.backgroundColor).toBe(Maple.canvas);
  });

  it("has the standard's 27 title on a phone, 18 in", async () => {
    await render(inShell(false, page));
    expect(titleStyle(name)).toMatchObject({ fontSize: 27, color: Maple.navy });
    expect(pageAround(name).box).toMatchObject({ paddingHorizontal: 18 });
  });
});
