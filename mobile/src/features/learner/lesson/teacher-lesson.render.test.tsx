/** A lesson of a course a teacher published, on the lesson page. */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';

import type { LessonActions } from './lesson-data';
import { LessonBody } from './LessonViews';
import { sameVideo, type TeacherLesson, teacherLessonPage } from './teacher-lesson-data';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: () => true } }));
jest.mock('@/lib/lessons/queries', () => ({ useOpenLiveRoom: () => ({ open: jest.fn(), busy: false }) }));

const lesson: TeacherLesson = {
  id: 5, course: 9, preview: false, title: 'Halves and quarters', summary: '', subject: 'Mathematics', strand: '', topic: 'Fractions', level: 'S1',
  updated: '2026-12-30T08:00:00Z', recording: null, link: null, live: null, place: { seconds: 0, done: false }, saved: false, objectives: [], chapters: [],
  transcript: [], prompts: [], notes: [], next: { id: 6, title: 'Try it', topic: 'Fractions', seconds: null }, check: null,
  in_course: { class: 9, title: 'Fractions on video', n: 1, of: 2, previous: null, next: { id: 6, title: 'Try it' } },
  checks: [
    { id: 11, question: 'Which is a half?', options: ['1/3', '2/4'], result: null },
    { id: 12, question: 'Which is a quarter?', options: ['2/8', '1/2'], result: { choice: 0, correct: true, note: 'Well done.' } },
  ],
  exercises: [], activities: [{ key: 'check', done: false }], practice_paper: null, quiz: null,
};
const video = (url: string): TeacherLesson => ({ ...lesson, recording: { url, seconds: 100 } });

describe('a lesson of a teacher’s course', () => {
  it('goes on to the next lesson of the same course', () => {
    expect(teacherLessonPage(lesson).next?.href).toEqual({ pathname: '/learn/lesson', params: { id: '6', course: '9' } });
    expect(teacherLessonPage(lesson).course).toMatchObject({ previous: null, next: { href: { params: { id: '6', course: '9' } } }, href: { pathname: '/learn/course', params: { course: '9' } } });
  });

  it('asks every question, each marked on its own, and shows what was already answered', async () => {
    const mark = jest.fn().mockResolvedValue({ choice: 1, correct: true, note: 'Right.' });
    await render(<LessonBody page={teacherLessonPage(lesson, { mark } as unknown as LessonActions)} />);
    expect(screen.getByText('Well done.')).toBeTruthy();
    expect(screen.getAllByText('Exercise')).toHaveLength(2);
    expect(screen.queryByText('Quick Check')).toBeNull();
    await fireEvent.press(screen.getByText('2/4'));
    expect(mark).toHaveBeenCalledWith(1, 11);
    expect(await screen.findByText('Right.')).toBeTruthy();
    expect(screen.queryByText('Save')).toBeNull();
  });

  it('never promises a recording that is not coming', async () => {
    await render(<LessonBody page={teacherLessonPage(lesson)} />);
    expect(screen.queryByText(/No recording yet/)).toBeNull();
    expect(screen.getByText(/answer its questions on this page/)).toBeTruthy();
  });

  it('opens a video kept on YouTube', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await render(<LessonBody page={teacherLessonPage({ ...lesson, link: { url: 'https://youtu.be/abc', title: 'Halves' } })} />);
    await fireEvent.press(screen.getByText('Watch the video on YouTube'));
    expect(open).toHaveBeenCalledWith('https://youtu.be/abc');
  });

  it('keeps the video playing when the lesson is read again with a newly signed link', () => {
    const before = video('/files/7/?sig=one');
    expect(sameVideo(before, video('/files/7/?sig=two')).recording?.url).toBe('/files/7/?sig=one');
    expect(sameVideo(before, video('/files/8/?sig=two')).recording?.url).toBe('/files/8/?sig=two');
  });
});
