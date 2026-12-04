/**
 * The photo panel beside the sign-in and sign-up forms: the same panel on both pages, greeting a
 * returning person with "Welcome back" on sign-in and a new one with "Join Maple" on sign-up.
 */
import { render, screen } from '@testing-library/react-native';

jest.mock('./reach', () => ({ useReachStats: () => [] }));

// eslint-disable-next-line import/first -- the panel must load after the mock above
import { JoinPanel } from './JoinPanel';

describe('join panel', () => {
  it('says "Join Maple" beside the sign-up form', async () => {
    await render(<JoinPanel page="sign-up" />);
    expect(screen.getByRole('header').props.children).toEqual(['Join ', expect.anything()]);
    expect(screen.getByText('Maple')).toBeTruthy();
    expect(screen.queryByText(/Welcome/)).toBeNull();
  });

  it('says "Welcome back" beside the sign-in form', async () => {
    await render(<JoinPanel page="sign-in" />);
    expect(screen.getByRole('header').props.children).toEqual(['Welcome ', expect.anything()]);
    expect(screen.getByText('back')).toBeTruthy();
    expect(screen.queryByText('Maple')).toBeNull();
  });
});
