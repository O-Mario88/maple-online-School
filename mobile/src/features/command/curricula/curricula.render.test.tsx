/**
 * Maple Command's Global Curriculum & Living Past-Paper Master Taxonomies in a real build is the design's own page
 * (CurriculaDesk / CurriculaPhone, frame and all) on the frameworks from the Go API; every control goes to the API or
 * saves what it says: adding a subject or a curriculum, a subject's menu, cloning a template, publishing a version,
 * the JSON export, the subject's template and its syllabus.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ShellContext } from '@/components/ui/screen';

import type { CurriculaApi } from './curricula-data';
import { CURRICULA_API } from './curricula-sample';

const mockRefetch = jest.fn();
const mockActions = { addSubject: jest.fn(), editSubject: jest.fn(), clone: jest.fn(), publish: jest.fn(), addCurriculum: jest.fn() };
let mockQuery: { data?: CurriculaApi; isError: boolean } = { isError: false };
jest.mock('./curricula-api', () => ({
  ...jest.requireActual('./curricula-api'),
  useCurriculaPage: () => ({ ...mockQuery, refetch: mockRefetch }),
  useCurriculaActions: () => mockActions,
}));
jest.mock('@/lib/auth/auth-context', () => ({
  ...jest.requireActual('@/lib/auth/auth-context'),
  useMe: () => ({ isPending: false, data: { full_name: 'Grace Admin', role: 'admin', memberships: [] } }),
}));
jest.mock('@/lib/inbox/queries', () => ({ ...jest.requireActual('@/lib/inbox/queries'), useUnreadCount: () => ({ data: 3 }) }));
const mockToast = jest.fn();
jest.mock('@/lib/toast', () => ({ toast: (m: string) => mockToast(m) }));
const mockSaveCsv = jest.fn();
jest.mock('@/lib/files/save-csv', () => ({ saveCsv: (...a: unknown[]) => mockSaveCsv(...a) }));
const mockSaveFile = jest.fn();
jest.mock('@/lib/files/save-file', () => ({ saveFile: (...a: unknown[]) => mockSaveFile(...a) }));
const mockPush = jest.fn();
jest.mock('expo-router', () => ({ ...jest.requireActual('expo-router'), router: { push: (...a: unknown[]) => mockPush(...a) } }));

// eslint-disable-next-line import/first -- the page must load after the mocks above
import { LiveCurricula } from './LiveCurricula';

const wrap = (node: ReactNode, wide: boolean) => (
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: wide ? 1440 : 390, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
    <QueryClientProvider client={new QueryClient()}>
      <ShellContext.Provider value={{ inShell: false, wide, contentWidth: wide ? 1440 : 390 }}>{node}</ShellContext.Provider>
    </QueryClientProvider>
  </SafeAreaProvider>
);
const draw = (wide = true) => render(wrap(<LiveCurricula title="Curricula" />, wide));
const press = (name: string | RegExp) => act(async () => fireEvent.press(screen.getAllByRole('button', { name }).at(-1)!));
const settle = () => act(async () => undefined);

describe('Maple Command’s Curricula on the design’s own page', () => {
  beforeEach(() => {
    mockQuery = { data: CURRICULA_API, isError: false };
    mockRefetch.mockReset();
    mockToast.mockReset();
    mockPush.mockReset();
    mockSaveCsv.mockReset().mockResolvedValue(undefined);
    mockSaveFile.mockReset().mockResolvedValue(undefined);
    Object.values(mockActions).forEach((f) => f.mockReset());
  });

  it('draws the API’s frameworks, tiles, subjects and preview in the design', async () => {
    await draw();
    expect(screen.getByText('Global Curriculum & Living Past-Paper Master Taxonomies')).toBeTruthy();
    expect(screen.getAllByText('UNEB – Uganda').length).toBeGreaterThan(0);
    expect(screen.getByText('UNEB, KCSE')).toBeTruthy();
    expect(screen.getByText('28% from last term')).toBeTruthy();
    expect(screen.getByText('Subjects (3)')).toBeTruthy();
    expect(screen.getByText('Showing 1–3 of 3 subjects')).toBeTruthy();
    expect(screen.getByText('Develops logical thinking and problem solving.')).toBeTruthy();
    expect(screen.getByText('Trigonometry')).toBeTruthy();
    expect(screen.getByText('Draft')).toBeTruthy();
  });

  it('names each framework by everything its button shows', async () => {
    await draw();
    expect(screen.getByRole('button', { name: 'UNEB – Uganda Uganda National Examinations Board 24 Subjects 13 Grades Active' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'CBC – Kenya Kenya Institute of Curriculum Development 0 Subjects 0 Grades Draft' })).toBeTruthy();
  });

  it('shows a framework’s own subjects, none until they are loaded', async () => {
    await draw();
    await press(/^KCSE – Kenya Kenya/);
    expect(screen.getByText('Subjects (0)')).toBeTruthy();
  });

  it('adds a subject through the API, and shows its refusal', async () => {
    mockActions.addSubject.mockResolvedValueOnce('Luganda is already in this framework.').mockResolvedValueOnce(undefined);
    await draw();
    await press('Add Subject');
    await act(async () => fireEvent.changeText(screen.getByLabelText('Subject name'), 'Luganda'));
    await press('Add Subject');
    expect(mockActions.addSubject).toHaveBeenCalledWith('uneb', { name: 'Luganda', category: 'STEM', levels: 'S1 – S6' });
    expect(mockToast).toHaveBeenCalledWith('Luganda is already in this framework.');
    await press('Add Subject');
    expect(mockToast).toHaveBeenLastCalledWith('Luganda added to UNEB as a draft. Schools see it after the next template version.');
  });

  it('clones the template for a school through the API', async () => {
    mockActions.clone.mockResolvedValue({ copyName: 'Gulu High School – UNEB (v3)' });
    await draw();
    await press('Clone Template');
    await act(async () => fireEvent.changeText(screen.getByLabelText('Reason'), 'Gulu High School'));
    await press('Clone Template');
    await settle();
    expect(mockActions.clone).toHaveBeenCalledWith('uneb', 'Gulu High School');
    expect(mockToast).toHaveBeenCalledWith('Created “Gulu High School – UNEB (v3)”.');
    expect(screen.getByText('Cloned this session: Gulu High School – UNEB (v3) • by Grace Admin')).toBeTruthy();
  });

  it('publishes the next version from Edit', async () => {
    mockActions.publish.mockResolvedValue({ version: 4 });
    await draw();
    await press('Edit');
    expect(screen.getByText('Publish UNEB v4')).toBeTruthy();
    await act(async () => fireEvent.changeText(screen.getByLabelText('Reason'), 'Added the 2025 papers'));
    await press('Publish v4');
    await settle();
    expect(mockActions.publish).toHaveBeenCalledWith('uneb', 'Added the 2025 papers');
    expect(mockToast).toHaveBeenCalledWith('UNEB v4 published. Schools’ copies stay on v3 until they update.');
  });

  it('exports the framework as JSON from its menu', async () => {
    await draw();
    await press('More options');
    await settle();
    expect(mockSaveFile).toHaveBeenCalledWith('UNEB-template-v3.json', expect.anything(), 'application/json');
    expect(mockToast).toHaveBeenCalledWith('UNEB template exported (JSON).');
  });

  it('adds a curriculum as a draft through the API', async () => {
    mockActions.addCurriculum.mockResolvedValue({ code: 'cbc' });
    await draw();
    await press('Add Curriculum');
    await act(async () => fireEvent.changeText(screen.getByLabelText('Short name'), 'CBC'));
    await act(async () => fireEvent.changeText(screen.getByLabelText('Full name'), 'CBC – Kenya'));
    await act(async () => fireEvent.press(screen.getByRole('radio', { name: 'International' })));
    await press('Add Curriculum');
    expect(mockActions.addCurriculum).toHaveBeenCalledWith({ short: 'CBC', name: 'CBC – Kenya', board: '', region: 'International', gradeRange: '' });
    expect(mockToast).toHaveBeenCalledWith('CBC added as a draft. Publish it before schools clone it.');
  });

  it('moves a subject to another category from its row menu', async () => {
    mockActions.editSubject.mockResolvedValue(undefined);
    await draw();
    await press('Options for row 1');
    await act(async () => fireEvent.press(screen.getByRole('radio', { name: 'Humanities' })));
    await press('Save Subject');
    expect(mockActions.editSubject).toHaveBeenCalledWith('uneb', 11, { category: 'Humanities', levels: 'P1 – S6', retired: false });
    expect(mockToast).toHaveBeenCalledWith('Mathematics is now Humanities, P1 – S6.');
  });

  it('opens a topic’s objectives, the syllabus and the subject’s template', async () => {
    await draw();
    await press('Trigonometry');
    expect(screen.getByText('13 grades × about 12 objectives each, tagged to lessons and questions.')).toBeTruthy();
    await press('View Full Syllabus');
    expect(mockPush).toHaveBeenCalledWith('/curriculum');
    await press('Download Template');
    await settle();
    expect(mockSaveCsv).toHaveBeenCalledWith('UNEB-Mathematics-template.csv', expect.stringContaining('UNEB,Mathematics,STEM,P1,Trigonometry'));
    expect(mockToast).toHaveBeenCalledWith('UNEB-Mathematics-template.csv saved: Mathematics’s grades and topics.');
  });

  it('draws the phone page', async () => {
    await draw(false);
    expect(screen.getByText('Shared national templates schools and teachers clone from.')).toBeTruthy();
    expect(screen.getByText('Mathematics')).toBeTruthy();
  });

  it('keeps the frame and offers to try again when the page can’t load', async () => {
    mockQuery = { isError: true };
    await draw();
    expect(screen.getByText('Could not load the curricula.')).toBeTruthy();
    await press('Try again');
    expect(mockRefetch).toHaveBeenCalled();
  });
});
