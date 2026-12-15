/**
 * Starting a conversation: a teacher picks the learner it is about from chips that show the learner's
 * name and class, and each chip is read by those words (WCAG 2.5.3 Label in Name, as axe checks the
 * built page), so voice control finds "Daniel Okello O-Level Mathematics" by what is on screen.
 */
import { render, screen } from '@testing-library/react-native';

import NewConversationScreen from '@/app/(app)/messages/new';

import { labelsMissingTheirWords } from '../../../test/label-in-name';

jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  useLocalSearchParams: () => ({}),
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
}));

jest.mock('@/lib/auth/auth-context', () => ({
  useMe: () => ({ data: { children: [], memberships: [{ status: 'active', role: 'teacher' }] } }),
}));

jest.mock('@/lib/messages/queries', () => ({
  useRecipients: () => ({
    isPending: false,
    isError: false,
    data: [
      { id: 1, name: 'Daniel Okello', class_name: 'O-Level Mathematics' },
      { id: 2, name: 'Grace N.', class_name: 'O-Level Mathematics' },
    ],
  }),
  useContacts: () => ({ isPending: false, isError: false, data: [] }),
  useStartThread: () => ({ busy: false, submit: jest.fn() }),
}));

describe('a new conversation', () => {
  it('reads each learner chip by the name and class it shows', async () => {
    await render(<NewConversationScreen />);
    expect(screen.getByRole('button', { name: 'Daniel Okello O-Level Mathematics' })).toBeTruthy();
    expect(labelsMissingTheirWords()).toEqual([]);
  });
});
