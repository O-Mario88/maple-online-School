/**
 * My Plan's Career Path in a real build (acceptance audit A66): it drew the sample only, so every real learner opened
 * an empty tab, even with a career saved.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';

import { mock } from '@/mock';

import { CareerPathPanel } from './CareerPath';
import type { LiveCompass } from './live-compass';

const sample = mock.learner.careerCompass;
const mockSave = jest.fn();
let mockLive: LiveCompass;

jest.mock('expo-router', () => ({ ...jest.requireActual('expo-router'), router: { push: jest.fn(), setParams: jest.fn() } }));
jest.mock('@/lib/mock', () => ({ ...jest.requireActual('@/lib/mock'), mockData: () => null }));
jest.mock('@/lib/access/access-context', () => ({ useAccess: () => ({ hasFeature: () => true }) }));
jest.mock('./live-compass', () => ({ useLiveCompass: () => mockLive }));

it('draws the learner’s saved career and keeps a step they tick', async () => {
  const career = sample.careers[1];
  const step = { id: 'a-1', text: 'Visit a hospital lab', due: '2027-02-01', done: false };
  const cc = { ...sample, saved: { ...sample.saved, careers: [career.id] }, actions: [step] };
  mockLive = { state: 'ready', cc, keeper: { owner: 'learner-66', save: mockSave } };
  await render(<CareerPathPanel phone={false} />);
  expect(screen.getByText('My Career Path')).toBeTruthy();
  expect(screen.getAllByText(career.title).length).toBeGreaterThan(0);
  expect(mockSave).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText(step.text));
  expect(mockSave).toHaveBeenCalledTimes(1);
  expect(mockSave).toHaveBeenLastCalledWith(expect.objectContaining({ saved_careers: [career.id], actions: [{ ...step, done: true }], answers: cc.answers }));
});

it('says when it did not load, and tries again', async () => {
  const retry = jest.fn();
  mockLive = { state: 'failed', retry };
  await render(<CareerPathPanel phone />);
  await fireEvent.press(screen.getByText('Try again'));
  expect(retry).toHaveBeenCalled();
});
