/**
 * The public site's one top bar (Dec 2026): every public page draws the homepage's bar, with the same links
 * in the same order, the search icon, English, Sign in and Get started; phones get its narrow version.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';

let mockWidth = 1920;

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: mockWidth, height: 1080, scale: 1, fontScale: 1 }),
}));
// Screens read the window through the app's hydration-safe hook (lib/window-size).
jest.mock('@/lib/window-size', () => ({ useWindowDimensions: () => ({ width: mockWidth, height: 1080, scale: 1, fontScale: 1 }) }));
jest.mock('@/lib/mock', () => ({ ...jest.requireActual('@/lib/mock'), MOCK_DATA: false, mockData: () => null, mockApi: () => null }));
jest.mock('@/lib/auth/auth-context', () => ({ ...jest.requireActual('@/lib/auth/auth-context'), useStartFree: () => jest.fn() }));
jest.mock('expo-router', () => ({ ...jest.requireActual('expo-router'), router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() } }));

// eslint-disable-next-line import/first -- the bar must load after the mocks above
import { HomeNav, SITE_LINKS } from './HomeNav';

const BAR = ['Home', 'Subjects', 'Live Classes', 'Curriculums', 'For Schools', 'For Teachers', 'Pricing', 'About'];

describe('the public top bar', () => {
  beforeEach(() => {
    mockWidth = 1920;
  });

  it('shows the homepage reference links in order, with the search icon, language and both buttons', async () => {
    await render(<HomeNav active="Curriculums" />);
    expect(SITE_LINKS).toEqual(BAR);
    for (const label of BAR) expect(screen.getByRole('link', { name: label })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Search' })).toBeTruthy();
    expect(screen.queryByPlaceholderText(/Search/)).toBeNull();
    expect(screen.getByText('English')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Get started' })).toBeTruthy();
    expect(screen.queryByText('More')).toBeNull();
  });

  it('opens sign-in from Sign in and sign-up from Get started, even where browsing free is offered', async () => {
    const { router } = jest.requireMock('expo-router');
    await render(<HomeNav />);
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
    expect(router.push).toHaveBeenLastCalledWith('/sign-in');
    await fireEvent.press(screen.getByRole('button', { name: 'Get started' }));
    expect(router.push).toHaveBeenLastCalledWith('/sign-up');
  });

  it("marks the page's section and no other", async () => {
    await render(<HomeNav active="Curriculums" />);
    expect(screen.getByRole('link', { name: 'Curriculums' }).props.accessibilityState).toEqual({ selected: true });
    expect(screen.getByRole('link', { name: 'Home' }).props.accessibilityState).toEqual({ selected: false });
  });

  it('marks nothing on a page outside the sections', async () => {
    await render(<HomeNav />);
    for (const label of BAR) expect(screen.getByRole('link', { name: label }).props.accessibilityState).toEqual({ selected: false });
  });

  it('gives phones the narrow bar: logo, Sign in, Get started and the menu', async () => {
    mockWidth = 430;
    await render(<HomeNav active="For Schools" />);
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Get started' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Menu' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Subjects' })).toBeNull();
  });

  it('keeps Sign in beside Get started on a 390px iPhone, and moves it into the menu below that', async () => {
    mockWidth = 390;
    await render(<HomeNav />);
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeTruthy();
    mockWidth = 375;
    await render(<HomeNav />);
    expect(screen.queryByRole('button', { name: 'Sign in' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Get started' })).toBeTruthy();
  });

  it('puts the section links in a navigation landmark, since a menubar may hold only menu items (axe aria-required-children)', async () => {
    await render(<HomeNav active="Home" />);
    let list = screen.getByRole('link', { name: 'Home' }).parent;
    while (list && list.props.accessibilityRole === undefined) list = list.parent;
    expect(list?.props.accessibilityRole).toBe('navigation');
    expect(list?.props.accessibilityLabel).toBe('Main');
  });
});
