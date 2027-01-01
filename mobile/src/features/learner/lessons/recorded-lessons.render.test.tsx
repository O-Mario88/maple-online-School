/** Recorded Live Lessons: what each recording says and opens, its filters and pages, and the other tab kept as it was. */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { KeptTabs } from './kept';
import { RecordedLessonsPhone, type RecordedLessonsProps, useRecordingsAsked } from './RecordedLessons';
import { EVERYTHING, lengthLabel, type Recording, recordingsPage, showing } from './recordings';

const mockSetParams = jest.fn();
jest.mock('expo-router', () => ({ router: { setParams: (...a: unknown[]) => mockSetParams(...a) }, useIsFocused: () => true, usePathname: () => '/learn/lessons' }));
jest.mock('@/lib/portal-context', () => ({ useOptionalPortal: () => 'learner' }));

const rec = (over: Partial<Recording>): Recording => ({
  key: 'k', title: 'Motion Graphs', subject: 'Physics', teacher: 'Ms. Achieng', held_at: '2026-12-30T21:30:00Z', seconds: 2400, watched: 0, done: false, available: true, locked: false, lesson: 7, url: null, ...over,
});
const ALL = [
  rec({ key: 'a', watched: 1085 }),
  rec({ key: 'b', title: 'Acids', subject: 'Chemistry', seconds: 4680 }),
  rec({ key: 'c', title: 'Summary', subject: 'English', watched: 2400, done: true }),
  rec({ key: 'd', title: 'Photosynthesis', subject: 'Biology', available: false, lesson: null }),
];

const inApp = (page: React.ReactElement) => (
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
    <KeptTabs>{page}</KeptTabs>
  </SafeAreaProvider>
);
const props = (over: Partial<RecordedLessonsProps> = {}): RecordedLessonsProps => ({ hero: null, asked: EVERYTHING, onAsk: jest.fn(), onOpen: jest.fn(), page: recordingsPage(ALL, EVERYTHING), ...over });

describe('Recorded Live Lessons', () => {
  it('says when each was held at the school, and where the learner stopped', async () => {
    await render(inApp(<RecordedLessonsPhone {...props()} />));
    // 21:30 UTC is past midnight in Uganda.
    expect(screen.getByText('Ms. Achieng  •  Thu 31 Dec 2026  •  Resume at 18:05')).toBeTruthy();
    expect(screen.getByText(/✓ Watched/)).toBeTruthy();
    expect(screen.getByText(/Your teacher has taken this recording down/)).toBeTruthy();
    expect(screen.getByText('Not available')).toBeTruthy();
    expect(screen.getByText('1–4 of 4')).toBeTruthy();
  });

  // A browser gives a `flex` in a column no height, so the picture, words and button landed on each other.
  it('lets a row on a phone be as tall as what is in it', async () => {
    await render(inApp(<RecordedLessonsPhone {...props()} />));
    let box = screen.getByText('Motion Graphs').parent?.parent ?? null;
    while (box && StyleSheet.flatten(box.props.style)?.flexDirection !== 'row') box = box.parent;
    expect(box).toBeTruthy();
    expect(StyleSheet.flatten(box?.props.style).flex).toBeUndefined();
  });

  it('opens the recording pressed, and nothing where it was taken down', async () => {
    const p = props();
    await render(inApp(<RecordedLessonsPhone {...p} />));
    for (const label of ['Resume: Motion Graphs', 'Watch Recording: Acids', 'Watch again: Summary']) await fireEvent.press(screen.getByLabelText(label));
    expect((p.onOpen as jest.Mock).mock.calls.map(([r]) => r.key)).toEqual(['a', 'b', 'c']);
    expect(screen.queryByLabelText(/Photosynthesis/)).toBeNull();
  });

  it('keeps the tab row and offers another try when the list can’t be read', async () => {
    const onRetry = jest.fn();
    await render(inApp(<RecordedLessonsPhone {...props({ page: undefined, error: 'Could not load your recorded lessons.', onRetry })} />));
    expect(screen.getAllByRole('tab')).toHaveLength(3);
    await fireEvent.press(screen.getByText('Try again'));
    expect(onRetry).toHaveBeenCalled();
  });

  it('tells no recordings yet from none that match, and clears what was asked', async () => {
    const onAsk = jest.fn();
    const none = recordingsPage([], EVERYTHING);
    const view = await render(inApp(<RecordedLessonsPhone {...props({ page: none, onAsk })} />));
    expect(screen.getByText(/No recordings yet/)).toBeTruthy();
    await view.rerender(inApp(<RecordedLessonsPhone {...props({ page: none, onAsk, asked: { ...EVERYTHING, words: 'zz' } })} />));
    await fireEvent.press(screen.getByText('Clear filters'));
    expect(onAsk).toHaveBeenCalledWith(EVERYTHING);
  });

  it('turns pages, and a new search starts at the first', async () => {
    const onAsk = jest.fn();
    const many = Array.from({ length: 34 }, (_, i) => rec({ key: String(i), title: `Class ${i}` }));
    const asked = { ...EVERYTHING, page: 2 };
    await render(inApp(<RecordedLessonsPhone {...props({ page: recordingsPage(many, asked), asked, onAsk })} />));
    expect(screen.getByText('21–34 of 34')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Previous page'));
    expect(onAsk).toHaveBeenLastCalledWith({ ...asked, page: 1 });
    await fireEvent.changeText(screen.getByLabelText('Search recordings'), 'acid');
    expect(onAsk).toHaveBeenLastCalledWith({ ...asked, words: 'acid', page: 1 });
  });

  it('keeps what was asked while another tab is open', async () => {
    function Asked() {
      const { asked, setAsked } = useRecordingsAsked();
      return <RecordedLessonsPhone {...props({ asked, onAsk: setAsked, page: recordingsPage(ALL, asked) })} />;
    }
    let show: (on: boolean) => void = () => undefined;
    function Page() {
      const [on, setOn] = useState(true);
      show = setOn;
      return on ? <Asked /> : null;
    }
    const view = await render(inApp(<Page />));
    await fireEvent.changeText(screen.getByLabelText('Search recordings'), 'acids');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { act } = require('@testing-library/react-native');
    await act(async () => show(false));
    await act(async () => show(true));
    await view.rerender(inApp(<Page />));
    expect(screen.getByLabelText('Search recordings').props.value).toBe('acids');
  });

  it('writes lengths and counts as the page shows them', () => {
    expect([lengthLabel(2400), lengthLabel(4680), lengthLabel(3600), lengthLabel(20)]).toEqual(['40 min', '1 h 18 min', '1 h', '1 min']);
    expect(showing({ page: 1, page_size: 20, total: 0, recordings: [] })).toBe('0');
  });
});
