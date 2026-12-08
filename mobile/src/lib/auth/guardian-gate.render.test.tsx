/**
 * A learner under 18 whose parent or guardian hasn't agreed yet can't use the signed-in app (the API answers 403
 * guardian_consent_required): the app sends them to /guardian-consent to ask one instead.
 */
import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { GuardianGate } from './guardian-gate';

let mockMe: { data?: { guardian_status?: string } } = {};
const mockRedirect = jest.fn();

jest.mock('./auth-context', () => ({ ...jest.requireActual('./auth-context'), useMe: () => mockMe }));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  Redirect: ({ href }: { href: string }) => {
    mockRedirect(href);
    return null;
  },
}));

const draw = () =>
  render(
    <GuardianGate>
      <Text>The app</Text>
    </GuardianGate>,
  );

beforeEach(() => mockRedirect.mockReset());

describe('GuardianGate', () => {
  it('sends a learner waiting for a guardian to ask one', async () => {
    mockMe = { data: { guardian_status: 'pending' } };
    await draw();
    expect(mockRedirect).toHaveBeenCalledWith('/guardian-consent');
    expect(screen.queryByText('The app')).toBeNull();
  });

  it('lets everyone else in, and does not wait on the account to load', async () => {
    for (const me of [{ data: { guardian_status: 'approved' } }, { data: { guardian_status: 'not_required' } }, {}]) {
      mockMe = me;
      await draw();
      expect(screen.getByText('The app')).toBeTruthy();
    }
    expect(mockRedirect).not.toHaveBeenCalled();
  });
});
