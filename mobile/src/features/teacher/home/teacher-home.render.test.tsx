/**
 * The teacher's home names its greeting as the page's one h1, on a desk and on a phone, so the page has a title
 * a screen reader can find (e2e/page-quality.spec.ts asks the same of the built page). Its tiles, tasks,
 * flagged learners and earnings bars are read by the words they show (axe's label-content-name-mismatch on
 * the real build), and the orange tiles' notes reach 4.5:1 on their tint.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { Palette } from '@/constants/palette';
import { contrast } from '@/lib/design-system/color';

import { labelsMissingTheirWords } from '../../../../test/label-in-name';

import { type ApiTeacherHome, teacherDashboardFromApi } from './dashboard';
import { TeacherHomeContent } from './TeacherHomeViews';

jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
}));

const NOW = new Date('2026-10-26T06:35:00Z');

/** A new teacher with nothing yet: the page's frame without any card's data. */
const fresh: ApiTeacherHome = {
  date: '2026-10-26',
  week: 1,
  weeks: 13,
  independent: true,
  first_class_id: null,
  next_class: null,
  ungraded: { count: 0, overdue: 0 },
  struggling: 0,
  unread_messages: 0,
  pending_tutoring: 0,
  tomorrow_lesson: null,
  earnings: {
    currency: 'UGX',
    week_minor: 0,
    change_pct: null,
    month_minor: 0,
    all_time_minor: 0,
    days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day) => ({ day, amount_minor: 0 })),
  },
  flagged: [],
  schedule: [],
};

/** A teacher with work waiting: a class soon, marking, a flagged learner and a week's earnings. */
const busy: ApiTeacherHome = {
  ...fresh,
  first_class_id: 4,
  next_class: {
    id: 9,
    source: 'live_session',
    subject: 'Mathematics',
    topic: 'Ratios',
    starts_at: '2026-10-26T07:00:00Z',
    duration_minutes: 40,
    enrolled: 12,
    meeting_link: 'https://meet.example.test/ratios',
    thumb: null,
  },
  ungraded: { count: 20, overdue: 3 },
  struggling: 24,
  unread_messages: 8,
  tomorrow_lesson: { title: 'Photosynthesis', subject: 'Biology', starts_at: '2026-10-27T07:00:00Z' },
  earnings: {
    ...fresh.earnings,
    week_minor: 86_000_000,
    change_pct: 5,
    days: fresh.earnings.days.map((d, i) => ({ ...d, amount_minor: (i + 1) * 15_000_000 })),
  },
  flagged: [
    { student_id: 7, class_id: 4, name: 'Grace N.', course: 'Mathematics', score: 41, reason: '17 assignments not handed in', level: 'high', intervened_today: false, photo: null },
  ],
};

/** No retries, so the cards' requests to an absent API settle at once and leave no timer behind. */
const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
afterEach(() => client.clear());

const draw = (wide: boolean, api: ApiTeacherHome = fresh) =>
  render(
    <QueryClientProvider client={client}>
      <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 1280, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
        <TeacherHomeContent
          d={teacherDashboardFromApi(api, 'Amina', '', NOW)}
          now={NOW}
          wide={wide}
          busyIds={new Set()}
          onIntervene={jest.fn()}
          onChangeDate={jest.fn()}
        />
      </SafeAreaProvider>
    </QueryClientProvider>,
  );

describe('the teacher’s home', () => {
  it.each([true, false])('names its greeting as the page’s one h1 (wide: %s)', async (wide) => {
    await draw(wide);
    const ones = screen.getAllByRole('header').filter((h) => h.props['aria-level'] === 1);
    expect(ones).toHaveLength(1);
    expect(ones[0]).toHaveTextContent(/^Good (morning|afternoon|evening), Amina!$/);
  });

  it.each([true, false])('reads its tiles, tasks, learners and earnings by the words they show (wide: %s)', async (wide) => {
    await draw(wide, busy);
    expect(screen.getByText('Grace N.')).toBeTruthy();
    expect(labelsMissingTheirWords()).toEqual([]);
  });

  it.each([
    ['Need support', busy],
    ['Nothing to mark', fresh],
  ] as const)('draws the orange tile note “%s” at 4.5:1 on its tint', async (note, api) => {
    await draw(true, api);
    const color = StyleSheet.flatten(screen.getByText(note).props.style).color as string;
    expect(contrast(color, Palette.orange100)).toBeGreaterThanOrEqual(4.5);
  });
});
