/** Video Lessons as Edwin asked for it (2 Jan 2027): filters on the left, five across and four down, page numbers. */
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ShellContext } from '@/components/ui/screen';

import { KeptTabs } from './kept';
import { VideoLessons } from './VideoLessonsViews';
import type { VideoHub, VideoLessonItem } from './videoLessons';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), setParams: jest.fn() }, useIsFocused: () => true, usePathname: () => '/learn/lessons' }));
jest.mock('@/lib/portal-context', () => ({ useOptionalPortal: () => 'learner' }));
jest.mock('@/lib/access/access-context', () => ({ useAccess: () => ({ lockFor: () => null }) }));
let mockWidth = 1440;
jest.mock('@/lib/window-size', () => ({ useWindowDimensions: () => ({ width: mockWidth, height: 900, scale: 1, fontScale: 1 }) }));

const lesson = (i: number, over: Partial<VideoLessonItem> = {}): VideoLessonItem => ({
  id: String(i), n: i, title: `Lesson title ${i}`, subject: 'Mathematics', level: 'S3', topic: i <= 30 ? 'Quadratics' : 'Graphs', seconds: 600, watched: 0, added: '2026-09-02', mine: true, board: 'y', ...over,
});
const LESSONS = [...Array.from({ length: 45 }, (_, i) => lesson(i + 1)), lesson(46, { subject: 'Physics', topic: 'Motion', watched: 300, title: 'Speed and velocity' })];
const HUB: VideoHub = { hero: null, lessons: LESSONS, subjects: ['Mathematics', 'Physics'], levels: [{ value: 'S3', label: 'S3' }], saved: { later: [], downloaded: [] }, quiz: true };

const draw = (wide: boolean, subject?: string) => {
  mockWidth = wide ? 1440 : 390;
  return render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: mockWidth, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <ShellContext.Provider value={{ inShell: true, wide }}>
        <KeptTabs>
          <VideoLessons hub={HUB} subject={subject} />
        </KeptTabs>
      </ShellContext.Provider>
    </SafeAreaProvider>,
  );
};
const titles = () => screen.getAllByText(/^Lesson title \d+$/).map((t) => t.props.children as string);
/** How wide a lesson's card is drawn. */
function cardWidth(title: string): number {
  let box = screen.getByText(title).parent;
  while (box && StyleSheet.flatten(box.props.style)?.width === undefined) box = box.parent;
  return StyleSheet.flatten(box?.props.style).width as number;
}

describe('Video Lessons', () => {
  it('shows twenty to a page on a laptop, five across beside the filters, and turns pages by number', async () => {
    await draw(true);
    expect(screen.getByText('1–20 of 46 lessons')).toBeTruthy();
    expect(titles()).toHaveLength(20);
    const room = 1440 - 26 * 2 - 264 - 28;
    const width = cardWidth('Lesson title 1');
    expect(width * 5 + 16 * 4).toBeLessThanOrEqual(room);
    expect(width * 6 + 16 * 5).toBeGreaterThan(room);
    await fireEvent.press(screen.getByLabelText('Page 3'));
    expect(screen.getByText('41–46 of 46 lessons')).toBeTruthy();
    expect(screen.getByLabelText('Page 3')).toBeSelected();
  });

  it('narrows by a subject and its topic in the left column, from the first page again', async () => {
    await draw(true);
    await fireEvent.press(screen.getByLabelText('Page 2'));
    const column = within(screen.getByLabelText('Find a video'));
    await fireEvent.press(column.getByText('Mathematics'));
    expect(screen.getByText('1–20 of 45 lessons')).toBeTruthy();
    await fireEvent.press(column.getByText('Graphs'));
    expect(screen.getByText('1–15 of 15 lessons • 0 completed')).toBeTruthy();
    expect(titles()[0]).toBe('Lesson title 31');
    expect(screen.queryByLabelText('Pages of videos')).toBeNull();
    // Pressed again, the topic is let go.
    await fireEvent.press(column.getByText('Graphs'));
    expect(screen.getByText('1–20 of 45 lessons')).toBeTruthy();
  });

  it('opens on the subject a link asks for, with its topic quiz', async () => {
    await draw(true, 'Physics');
    expect(screen.getByText('1–1 of 1 lesson')).toBeTruthy();
    expect(screen.getByText('Your Progress in Physics')).toBeTruthy();
    expect(screen.getByText('Take Topic Quiz')).toBeTruthy();
  });

  it('puts two across on a phone, and the same filters behind one button', async () => {
    await draw(false);
    expect(cardWidth('Lesson title 1')).toBe(169);
    expect(screen.queryByLabelText('Find a video')).toBeNull();
    await fireEvent.press(screen.getByText('Subjects and filters'));
    await fireEvent.press(screen.getByText('Mathematics'));
    await fireEvent.press(screen.getByText('Show 45 lessons'));
    expect(screen.getByText('Subjects and filters: Mathematics')).toBeTruthy();
    expect(screen.getByText('1–20 of 45 lessons')).toBeTruthy();
  });
});
