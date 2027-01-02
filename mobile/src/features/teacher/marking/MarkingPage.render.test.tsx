/**
 * The teacher's marking workspace as drawn (Edwin's design of 24 Dec 2026): the class's submissions, the open
 * learner's work, its assessment and what follows it. The rules the design states are checked here: a correction is
 * a new version that keeps the one it corrects and needs a reason and an explanation, a suggestion records nothing
 * until the teacher marks the work, and independence is never shown as one percentage.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Dimensions } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { mock } from '@/mock';

import { type MarkingStage, useSampleMarking } from './marking-sample';
import { MarkingPage } from './MarkingPage';
import type { WorkTab } from './useMarkingPage';

function Sample({ stage, tab }: { stage: MarkingStage; tab?: WorkTab }) {
  const { view, actions } = useSampleMarking(mock.teacher.markingWorkspace, stage);
  return <MarkingPage view={view} actions={actions} startTab={tab} />;
}

/** The sample with some actions refused, as a server may refuse them. */
function Refusing({ refused }: { refused: string }) {
  const { view, actions } = useSampleMarking(mock.teacher.markingWorkspace, 'assessed');
  const no = async () => {
    throw new Error(refused);
  };
  return <MarkingPage view={view} actions={{ ...actions, correct: no, highlight: no, assess: no }} />;
}

const drawRefusing = (refused: string) =>
  render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 1440, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <Refusing refused={refused} />
    </SafeAreaProvider>,
  );

const draw = (stage: MarkingStage = 'assessed', tab?: WorkTab) =>
  render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 1440, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <Sample stage={stage} tab={tab} />
    </SafeAreaProvider>,
  );

const press = (name: string) => fireEvent.press(screen.getByLabelText(name));

const windowOf = (width: number) => {
  const size = { width, height: 900, scale: 1, fontScale: 1 };
  Dimensions.set({ window: size, screen: size });
};

beforeEach(() => windowOf(1440));

describe('the marking workspace', () => {
  it('opens on the mockup: the class’s progress, the queue, the open learner’s work and released assessment', async () => {
    await draw();

    expect(screen.getByText('32 of 46 marked')).toBeTruthy();
    expect(screen.getByLabelText('Daniel Okello, Assessed, 16 out of 20')).toBeTruthy();
    expect(screen.getByLabelText('David Mugisha, Missing, no score yet')).toBeTruthy();
    expect(screen.getByText('60,000 ÷ 390,000 × 100 = 15.38%')).toBeTruthy();
    expect(screen.getByText('Use total cost, not sales, as the denominator.')).toBeTruthy();
    // Daniel's row and his assessment, and one more learner on the first page with the same score.
    expect(screen.getAllByText('16/20')).toHaveLength(3);
    expect(screen.getByText('AI suggestion reviewed by teacher')).toBeTruthy();
    expect(screen.getByText('Correct assessment')).toBeTruthy();
    expect(screen.getByText('Percentage profit practice')).toBeTruthy();
  });

  it('shows independence as separate counts and never as one percentage', async () => {
    await draw();

    expect(screen.getByLabelText('Independent problem-solving: 3 of 5 tasks')).toBeTruthy();
    expect(screen.getByLabelText('Self-correction: 2 of 3 opportunities')).toBeTruthy();
    expect(screen.getByText('Pending')).toBeTruthy();
    expect(screen.queryByText(/independence score: /i)).toBeNull();
    expect(screen.queryByText(/% independent/i)).toBeNull();
  });

  it('will not preview a correction without a changed mark, a reason and an explanation', async () => {
    await draw();
    await press('Correct assessment');

    expect(screen.getByLabelText('Preview Changes').props.accessibilityState.disabled).toBe(true);
    await fireEvent.changeText(screen.getByLabelText('Corrected marks for Calculations'), '5');
    expect(screen.getByLabelText('Preview Changes').props.accessibilityState.disabled).toBe(true);
    await press('Reason for correction: none chosen');
    await press('Valid alternative solution overlooked');
    expect(screen.getByText('Explain the correction. Every correction needs an explanation.')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Teacher’s explanation'), 'The supporting explanation was overlooked.');

    expect(screen.getByLabelText('Preview Changes').props.accessibilityState.disabled).toBe(false);
  });

  it('takes a changed competency level as a correction on its own', async () => {
    await draw();
    await press('Correct assessment');
    await press('Reason for correction: none chosen');
    await press('Incorrect competency level');
    await fireEvent.changeText(screen.getByLabelText('Teacher’s explanation'), 'The working shows the method is secure.');
    expect(screen.getByLabelText('Preview Changes').props.accessibilityState.disabled).toBe(true);
    expect(screen.getByLabelText('Calculations: Developing').props.accessibilityState.checked).toBe(true);
    await press('Calculations: Demonstrating competency');

    expect(screen.getByLabelText('Preview Changes').props.accessibilityState.disabled).toBe(false);
  });

  it('says why a correction was refused, in the server’s words, and keeps the drawer open with what was typed', async () => {
    await drawRefusing('Only assessed work can be corrected.');
    await press('Correct assessment');
    await fireEvent.changeText(screen.getByLabelText('Corrected marks for Calculations'), '5');
    await press('Reason for correction: none chosen');
    await press('Marking error');
    await fireEvent.changeText(screen.getByLabelText('Teacher’s explanation'), 'Miscounted.');
    await press('Preview Changes');
    await fireEvent.press(screen.getByLabelText('Confirm Correction'));

    expect(await screen.findByText('Only assessed work can be corrected.')).toBeTruthy();
    expect(screen.getByLabelText('Confirm Correction')).toBeTruthy();
    expect(screen.queryByText('Version 2. Every earlier version is kept in History.')).toBeNull();
  });

  it('says why a mark on a line was refused, on the page', async () => {
    await drawRefusing('That line is not in the learner’s working.');
    await press('60,000 ÷ 390,000 × 100 = 15.38%. Highlighted. 1 comment. Press to take the highlight off');

    expect(await screen.findByText('That line is not in the learner’s working.')).toBeTruthy();
  });

  it('records a correction as a new version and keeps the first in the history', async () => {
    await draw();
    await press('Correct assessment');
    await fireEvent.changeText(screen.getByLabelText('Corrected marks for Calculations'), '5');
    await fireEvent.changeText(screen.getByLabelText('Corrected marks for Reflection'), '2');
    await press('Reason for correction: none chosen');
    await press('Valid alternative solution overlooked');
    await fireEvent.changeText(screen.getByLabelText('Teacher’s explanation'), 'The supporting explanation was overlooked.');
    await press('Preview Changes');
    expect(screen.getByText(/Python learning analytics$/)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Confirm Correction'));

    expect(await screen.findByText('Version 2. Every earlier version is kept in History.')).toBeTruthy();
    expect(screen.getAllByText('18/20').length).toBeGreaterThan(0);
    await press('History');
    expect(screen.getByText('Assessment confirmed — 16/20')).toBeTruthy();
    expect(screen.getByText(/^Assessment corrected — 18\/20/)).toBeTruthy();
  });

  it('shows a suggestion beside empty marks, and records nothing until the teacher marks the work', async () => {
    await draw();
    await press('Page 3');
    await press('Joshua Kato, AI review ready, no score yet');

    expect(screen.getByText('AI suggested score: 16/20 — 80%')).toBeTruthy();
    expect(screen.getByText('Awaiting teacher verification')).toBeTruthy();
    expect(screen.getByLabelText('Mark as assessed').props.accessibilityState.disabled).toBe(true);
    await press('Accept suggested marks');
    expect(screen.getByLabelText('Joshua Kato, AI review ready, no score yet')).toBeTruthy();
    // The marks are in, but the level on each criterion is the teacher's to give: no suggestion fills it.
    expect(screen.getByText('Competency assessment')).toBeTruthy();
    expect(screen.getByLabelText('Mark as assessed').props.accessibilityState.disabled).toBe(true);
    for (const criterion of ['Understanding', 'Planning', 'Calculations', 'Justification', 'Reflection', 'Changed conditions']) {
      await press(`${criterion}: Demonstrating competency`);
    }
    await fireEvent.press(screen.getByLabelText('Mark as assessed'));

    expect(await screen.findByLabelText('Joshua Kato, Assessed, 16 out of 20')).toBeTruthy();
    expect(screen.getByText('33 of 46 marked')).toBeTruthy();
  });

  it('lets the teacher mark by hand where the suggestion is set aside', async () => {
    await draw();
    await press('Page 3');
    await press('Joshua Kato, AI review ready, no score yet');
    await press('Reject suggestion');

    expect(screen.queryByText('AI suggested score: 16/20 — 80%')).toBeNull();
    expect(screen.queryByText('AI observations')).toBeNull();
    expect(screen.getByLabelText('Marks for Calculations')).toBeTruthy();
  });

  it('takes back the marks a suggestion put in once it is set aside, and keeps those the teacher changed', async () => {
    await draw();
    await press('Page 3');
    await press('Joshua Kato, AI review ready, no score yet');
    await press('Accept suggested marks');
    await fireEvent.changeText(screen.getByLabelText('Marks for Calculations'), '1');
    await press('Reject suggestion');

    expect(screen.getByLabelText('Marks for Calculations').props.value).toBe('1');
    expect(screen.getByLabelText('Marks for Understanding').props.value).toBe('');
  });

  it('turns the queue to the page of the learner the teacher moves on to', async () => {
    await draw();
    await press('Esther Achieng, Awaiting marking, no score yet');
    await press('Next learner');

    expect(screen.getByLabelText('Faith Akello, Assessed, 18 out of 20')).toBeTruthy();
    expect(screen.queryByLabelText('Esther Achieng, Awaiting marking, no score yet')).toBeNull();
  });

  it('says a learner has handed nothing in, and offers nothing to assess', async () => {
    await draw();
    await press('David Mugisha, Missing, no score yet');

    expect(screen.getByText('David has not handed in this work.')).toBeTruthy();
    expect(screen.getByText('There is no work to assess yet.')).toBeTruthy();
    expect(screen.queryByText('Schedule follow-up')).toBeNull();
  });

  it('cancels a follow-up with a reason, keeps it in the list as cancelled and offers no further change', async () => {
    await draw();
    await press('Cancel Percentage profit practice');

    expect(screen.getByLabelText('Cancel Follow-up').props.accessibilityState.disabled).toBe(true);
    expect(screen.getByText(/Completed work and previous assessment evidence will be preserved\./)).toBeTruthy();
    await press('Cancellation reason: none chosen');
    await press('Competency already demonstrated');
    await fireEvent.press(screen.getByLabelText('Cancel Follow-up'));

    expect(await screen.findByText(/Cancelled$/)).toBeTruthy();
    expect(screen.queryByLabelText('Cancel Percentage profit practice')).toBeNull();
    expect(screen.queryByLabelText('Reschedule Percentage profit practice')).toBeNull();
  });

  it('schedules the proposed follow-up: three resources to study alone, a session, a reassessment and a retention review', async () => {
    await draw();
    await press('Schedule follow-up');

    expect(screen.getByText('33 minutes of study and practice')).toBeTruthy();
    expect(screen.getByLabelText('Notify authorised parent or guardian').props.accessibilityState.checked).toBe(false);
    await fireEvent.press(screen.getByLabelText('Schedule Follow-up'));

    // On the Follow-up card, beside its place on the AI recommendation card.
    expect(await screen.findAllByText('Understanding Percentage Profit')).toHaveLength(2);
    expect(screen.getByText('Comparing Printing Suppliers')).toBeTruthy();
    expect(screen.getByText('Retention review')).toBeTruthy();
  });

  it('asks for a success criterion before a follow-up can be previewed or scheduled', async () => {
    await draw();
    await press('Schedule follow-up');
    while (screen.queryByLabelText('Remove success criterion 1')) await press('Remove success criterion 1');

    expect(screen.getByText('Give at least one success criterion.')).toBeTruthy();
    expect(screen.getByLabelText('Preview Follow-up').props.accessibilityState.disabled).toBe(true);
    expect(screen.getByLabelText('Schedule Follow-up').props.accessibilityState.disabled).toBe(true);
  });

  it('compares the reassessment with the first assessment once the follow-up is done', async () => {
    await draw('improved');

    expect(screen.getByText('Improvement results')).toBeTruthy();
    expect(screen.getByText('+16 pp')).toBeTruthy();
    expect(screen.getByText('Confirm proficiency')).toBeTruthy();
  });

  it('folds the queue to the open learner on a phone, and opens it to choose another', async () => {
    windowOf(390);
    await draw();

    expect(screen.getByLabelText('Daniel Okello, Assessed, 16 out of 20')).toBeTruthy();
    expect(screen.queryByLabelText('Amina Namusoke, Assessed, 18 out of 20')).toBeNull();
    await press('Show all submissions');
    await press('Amina Namusoke, Assessed, 18 out of 20');

    expect(screen.getAllByText('Amina Namusoke').length).toBeGreaterThan(1);
    expect(screen.queryByLabelText('Daniel Okello, Assessed, 16 out of 20')).toBeNull();
  });

  it('keeps the competency levels and generic skills on the Evidence tab', async () => {
    await draw('assessed', 'evidence');

    expect(screen.getByText('Curriculum competency achievement')).toBeTruthy();
    expect(screen.getByText('Calculate percentage profit')).toBeTruthy();
    expect(screen.getByText('Generic skills evidence')).toBeTruthy();
  });
});

// Edwin, 24 December 2026: "create a card on the right column below Learning Independence card for AI recommendation".
describe('the AI recommendation card', () => {
  it('says what the marked work shows and what to set next, one of each kind', async () => {
    await draw();

    expect(screen.getByText('AI recommendation')).toBeTruthy();
    expect(screen.getByText('Marks were lost on Reflection (1/2), Changed conditions (1/2) and Calculations (4/6).')).toBeTruthy();
    expect(screen.getByText('Targeted revision and independent practice')).toBeTruthy();
    expect(screen.getByText('Video lesson  ·  8 min  ·  Revises the correct denominator')).toBeTruthy();
    expect(screen.getByText('Profit and Loss Exercise')).toBeTruthy();
    expect(screen.queryByText('Business Arithmetic Study Squad')).toBeNull();
    expect(screen.getByText('Worked out from the marks and levels you gave. Nothing is set until you schedule it.')).toBeTruthy();
  });

  it('takes its resources into the follow-up drawer, ticked, and schedules nothing itself', async () => {
    await draw();
    await press('Use in a follow-up');

    const ticked = (name: RegExp) => screen.getByRole('checkbox', { name }).props.accessibilityState?.checked;
    expect(ticked(/^Understanding Percentage Profit/)).toBe(true);
    expect(ticked(/^Profit and Loss Exercise/)).toBe(true);
    expect(ticked(/^Business Arithmetic Study Squad/)).toBe(false);
    // Ready to schedule as it opens: no reassessment is among them, so no reassessment day is asked for.
    expect(screen.getByLabelText('Schedule Follow-up').props.accessibilityState.disabled).toBe(false);
  });

  it('waits for the teacher’s marks', async () => {
    await draw();
    await press('Page 3');
    await press('Joshua Kato, AI review ready, no score yet');

    expect(screen.getByText('Mark this work to see what is recommended next.')).toBeTruthy();
    expect(screen.queryByText('Use in a follow-up')).toBeNull();
  });
});
