/**
 * The teacher's Study Squads page as drawn (Edwin's designs of 24 Dec 2026): its five tabs, and the rules they state.
 * A chat opens only when its whole set-up is done, a decision that takes a message away carries a private note, and
 * the class is grouped only after the teacher has seen the squads.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Dimensions } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { mock } from '@/mock';

import type { RoomTab } from './squad-room';
import type { PageTab } from './squads-page';
import { useSampleSquads } from './squads-sample';
import { SquadsPage } from './SquadsPage';
import { FaceStack } from '@/features/learner/activity/parts';

function Sample({ tab, squad, room, plan }: { tab?: PageTab; squad?: string; room?: RoomTab; plan?: string }) {
  const { view, actions } = useSampleSquads(mock.teacher.studySquads, squad);
  return <SquadsPage view={view} actions={actions} startTab={tab} startRoomTab={room} plan={plan} />;
}

const draw = (tab?: PageTab, squad?: string, room?: RoomTab, plan?: string) =>
  render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 1440, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <Sample tab={tab} squad={squad} room={room} plan={plan} />
    </SafeAreaProvider>,
  );
const press = (name: string) => fireEvent.press(screen.getByLabelText(name));
const isOff = (name: string) => screen.getByLabelText(name).props.accessibilityState?.disabled === true;

beforeEach(() => {
  const size = { width: 1440, height: 900, scale: 1, fontScale: 1 };
  Dimensions.set({ window: size, screen: size });
});

describe('the Study Squads page', () => {
  it('opens on the class’s squads with what waits beside them', async () => {
    await draw();

    for (const words of ['Class squads', 'Upcoming discussion', 'Needs review', 'Before opening chat', 'Review setup']) expect(screen.getByText(words)).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Moderation 3' })).toBeTruthy();
  });

  it('opens the squads of a live class once the teacher has looked at them', async () => {
    await draw();
    expect(screen.getByText(/^Today, 10:00 AM · 15 learners came · 2 squads ready$/)).toBeTruthy();
    await press('Review and open the squads of Percentages in the market');
    for (const words of ['Main discussion', 'The chat starts with', '“Why do we divide by the cost price?”', 'Squad 1 · 8 learners', 'Squad 2 · 7 learners']) expect(screen.getByText(words)).toBeTruthy();

    const [first] = mock.teacher.studySquads.offers[0].groups[0];
    await press('Change Squad 1');
    await press(`Squad for ${first.name}: Squad 1`);
    await fireEvent.press(screen.getByRole('radio', { name: 'In no squad' }));
    expect(screen.getByText('Squad 1 · 7 learners')).toBeTruthy();
    expect(screen.getByText('In no squad · 1')).toBeTruthy();

    await press('Open 2 squads');
    expect(await screen.findByText('Percentages in the market, squad 2')).toBeTruthy();
    expect(screen.queryByText('From your live class')).toBeNull();
  });

  it('draws a learner with no photo by the first letter of their name', async () => {
    await render(<FaceStack faces={[null, null]} names={['Denis O.', 'Fred L.']} size={28} />);

    expect(screen.getByText('D', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByText('F', { includeHiddenElements: true })).toBeTruthy();
  });

  it('keeps a phone’s contributions to two columns, so no word is cut in half', async () => {
    const size = { width: 390, height: 844, scale: 1, fontScale: 1 };
    Dimensions.set({ window: size, screen: size });
    await draw('work');

    expect(screen.queryByText('Evidence')).toBeNull();
    expect(screen.getByText('Coordinator')).toBeTruthy();
    expect(screen.getByText('Project plan')).toBeTruthy();
  });

  it('asks for a private note before a message is removed, and keeps the chat paused after', async () => {
    await draw('moderation');
    expect(isOff('Review decision')).toBe(true);

    await press('Remove message');
    await press('Review decision');
    expect(screen.getByText('Write a private note first: go back and explain your decision.')).toBeTruthy();
    expect(screen.getAllByLabelText('Remove message').at(-1)?.props.accessibilityState?.disabled).toBe(true);

    await press('Close');
    await fireEvent.changeText(screen.getByLabelText('Private note'), 'Unkind to a classmate.');
    await press('Review decision');
    await fireEvent.press(screen.getAllByLabelText('Remove message').at(-1)!);
    expect(await screen.findByRole('tab', { name: 'Moderation 2' })).toBeTruthy();
  });

  it('plans a session, moves one that is coming, and closes one that was held with its summary', async () => {
    await draw('live');
    await press('End session');
    const coming = 'A trader sells at 25% profit. Why is the cost price the whole?';
    const held = 'Which is larger, 3/8 or 40%? Show two ways.';
    for (const words of ['Planned sessions', 'Each one has a question the squad answers together', coming, held, 'Thu, 31 Dec · 4:00 PM', 'Today · 3:00 PM']) expect(screen.getByText(words)).toBeTruthy();
    expect(screen.queryByLabelText(`Move: ${held}`)).toBeNull();

    await press('Plan a session');
    expect(isOff('Plan session')).toBe(true);
    await fireEvent.changeText(screen.getByLabelText('Question to answer'), 'What is 15% of UGX 40,000?');
    await press('Plan session');
    expect(await screen.findByText('What is 15% of UGX 40,000?')).toBeTruthy();
    expect(screen.queryByText('Plan a squad session')).toBeNull();

    await press(`Move: ${coming}`);
    expect(isOff('Move session')).toBe(true);
    await press('How long: 40 minutes');
    await press('60 minutes');
    await press('Move session');
    expect(screen.queryByText('Move this session')).toBeNull();

    await press(`Close with a summary: ${held}`);
    expect(screen.getByText('Brian S., Ruth A.')).toBeTruthy();
    expect(isOff('Close session')).toBe(true);
    await fireEvent.changeText(screen.getByLabelText('What the squad decided'), '40% is larger: 3/8 is 37.5%.');
    await press('Close session');
    expect(screen.queryByText(held)).toBeNull();

    await press(`Cancel: ${coming}`);
    await press('Cancel session');
    expect(screen.queryByText(coming)).toBeNull();
  });

  it('opens the form on the squad a follow-up plan names, and says a closed chat comes first', async () => {
    await draw('live', undefined, undefined, 'geometry-circle');
    expect(screen.getByText('Plan a squad session')).toBeTruthy();
    expect(screen.getByLabelText('Squad: Geometry Circle')).toBeTruthy();
    expect(screen.getByText('Open this squad’s chat first: the question is answered there.')).toBeTruthy();
  });

  it('says whose part of the group work is missing and reminds only them', async () => {
    await draw('work');
    expect(screen.getByText('4 of 5 received')).toBeTruthy();

    await press('Remind Samuel O.');
    expect(await screen.findByText('Reminded')).toBeTruthy();
  });

  it('lights a hand until the teacher acknowledges it', async () => {
    await draw('live');
    await press('Acknowledge');

    expect(screen.queryByText('Acknowledge')).toBeNull();
  });

  it('shows an event with what changed and why', async () => {
    await draw('log');
    await press('10:18 AM, Chat paused, Algebra Lab, by Daniel Kato');

    expect(screen.getByText('Discussion paused while a learner report is reviewed.')).toBeTruthy();
    await press('View moderation case');
    expect(screen.getByText('Reporter identity protected')).toBeTruthy();
  });

  it('suggests squads for a topic and makes them only when the teacher says so', async () => {
    await draw();
    await press('Group learners');
    expect(isOff('Suggest squads')).toBe(true);

    await press('Topic: none chosen');
    await press('Fractions');
    await press('Suggest squads');
    expect(await screen.findByText('Check the squads')).toBeTruthy();
    expect(screen.getAllByText('Closed')).toHaveLength(1);

    await press('Create 10 squads');
    expect((await screen.findAllByText('Fractions 1')).length).toBeGreaterThan(0);
    expect(screen.queryByText('Check the squads')).toBeNull();
    // A new squad's chat is closed until its own set-up is finished.
    expect(screen.getAllByText('Closed')).toHaveLength(11);
  });
});

describe('one squad’s workspace', () => {
  const open = (room: RoomTab, squad = 'business-arithmetic') => draw('squads', squad, room);

  it('opens from the squad’s row and goes back to the list', async () => {
    await draw();
    await press('Manage Business Arithmetic');
    expect(screen.getByText('What this squad is for')).toBeTruthy();

    await press('Back to Study Squads');
    expect(screen.getByText('Class squads')).toBeTruthy();
  });

  it('corrects a mistake in the thread and takes the correct mark off it', async () => {
    await open('discussion');
    await press('Actions for Joel K.’s message at 4:18 PM');
    await press('Correct a mistake');
    expect(isOff('Save correction')).toBe(true);

    await fireEvent.changeText(screen.getByLabelText('Correction'), 'Rent counts too.');
    await press('Save correction');
    expect(await screen.findByText('Rent counts too.')).toBeTruthy();
    expect(screen.queryByText('Checked: correct')).toBeNull();
  });

  it('removes a message only with a private note, and can restore it', async () => {
    await open('discussion');
    await press('Actions for Amina N.’s message at 3:01 PM');
    await press('Remove');
    expect(isOff('Remove message')).toBe(true);

    await fireEvent.changeText(screen.getByLabelText('Private note'), 'Off the topic.');
    await press('Remove message');
    await press('Restore message');
    expect(screen.queryByText('Removed')).toBeNull();
    expect(screen.queryByText('Off the topic.')).toBeNull();
  });

  it('mutes a learner for some days and lets them write again', async () => {
    await open('members');
    await press('Manage Joel K.');
    await press('Mute for 3 days');
    expect(await screen.findByText('Can’t write until 27/12/2026')).toBeTruthy();

    await press('Let them write again');
    expect(screen.queryByText('Can’t write until 27/12/2026')).toBeNull();
  });

  it('shows who did better alone, and leaves out what was done with help', async () => {
    await open('progress', 'number-sense');

    expect(screen.getByText('2 of 3 learners did better')).toBeTruthy();
    expect(screen.getByText('Can’t compare')).toBeTruthy();
    expect(screen.getByText('1 learner left out: one piece of work was done with help.')).toBeTruthy();
  });

  it('shows how each learner took part, apart from their marks', async () => {
    await open('progress');

    expect(screen.getByText('Taking part')).toBeTruthy();
    // Daniel’s one message is held for the teacher, so it does not count.
    expect(screen.getAllByText('1 message')).toHaveLength(4);
    expect(screen.getByText('No messages')).toBeTruthy();
    expect(screen.getByText('0 of 1 handed in')).toBeTruthy();
    expect(screen.getAllByText('1 of 1 handed in')).toHaveLength(4);
    expect(screen.getByText(/Time online is not measured/)).toBeTruthy();
  });

  it('keeps the settings until they can be saved, and ends a squad only with a reason', async () => {
    await open('settings');
    await fireEvent.changeText(screen.getByLabelText('Squad name'), 'Algebra Lab');
    expect(isOff('Save settings')).toBe(true);

    await fireEvent.changeText(screen.getByLabelText('Squad name'), 'Market Maths');
    await press('Save settings');
    expect(await screen.findByText('Saved.')).toBeTruthy();

    await press('End squad');
    expect(isOff('End Market Maths')).toBe(true);
    await fireEvent.changeText(screen.getByLabelText('Reason'), 'The term is over.');
    await press('End Market Maths');
    expect(await screen.findByText('Class squads')).toBeTruthy();
    expect(screen.queryByText('Market Maths')).toBeNull();
  });
});

describe('learners asking to join a squad', () => {
  const draws = () => draw('squads', 'algebra-lab', 'members');

  it('adds one with a press', async () => {
    await draws();
    expect(screen.getByText('Asking to join')).toBeTruthy();
    expect(screen.getByText('Asked today, 9:40 AM')).toBeTruthy();
    await press('Add Ruth A. to the squad');
    await screen.findByText('5 of 5 learners. The squad is full: raise the maximum in Settings to add another.');
    expect(screen.queryByText('Asking to join')).toBeNull();
    expect(screen.getByLabelText('Manage Ruth A.')).toBeTruthy();
  });

  it('says not now with a word if the teacher wishes, and leaves them out', async () => {
    await draws();
    await press('Not now for Ruth A.');
    await fireEvent.changeText(screen.getByLabelText('A word to Ruth (optional)'), 'Finish the exercise first.');
    await press('Tell Ruth');
    expect(screen.queryByText('Asking to join')).toBeNull();
    expect(screen.queryByLabelText('Manage Ruth A.')).toBeNull();
  });
});

describe('asking learners into a squad', () => {
  // Four learners in five places, so there is room to ask one in.
  const lab = mock.teacher.studySquads.squads.find((q) => q.id === 'algebra-lab')!;
  const box = async () => {
    await draw('squads', lab.id, 'members');
    await press('Invite learners');
  };
  const outside = 'Daniel Okello';

  it('needs a learner, what the squad is for and what they can do instead', async () => {
    await box();
    expect(screen.getByText('Nobody joins until they say yes. Saying no costs nothing.')).toBeTruthy();
    expect(isOff('Send invitations')).toBe(true);

    await press(outside);
    expect(isOff('Send 1 invitation')).toBe(true);
    await fireEvent.changeText(screen.getByLabelText('What the squad is for'), 'Four weeks on percentages before the test.');
    expect(isOff('Send 1 invitation')).toBe(true);
    await fireEvent.changeText(screen.getByLabelText('What they can do instead'), 'The same practice alone, on My Plan.');
    expect(isOff('Send 1 invitation')).toBe(false);
  });

  it('leaves a learner outside the squad until they answer', async () => {
    await box();
    await press(outside);
    await fireEvent.changeText(screen.getByLabelText('What the squad is for'), 'Percentages.');
    await fireEvent.changeText(screen.getByLabelText('What they can do instead'), 'Alone.');
    await press('Send 1 invitation');
    await press('Invite learners');
    expect(screen.getByText(/^Invited\. They can answer until /)).toBeTruthy();
    expect(screen.queryByRole('checkbox', { name: outside })).toBeNull();
  });
});
