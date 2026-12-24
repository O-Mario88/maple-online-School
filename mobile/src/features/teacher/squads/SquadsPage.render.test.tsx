/**
 * The teacher's Study Squads page as drawn (Edwin's designs of 24 Dec 2026): its five tabs, and the rules they state.
 * A chat opens only when its whole set-up is done, a decision that takes a message away carries a private note, and
 * the class is grouped only after the teacher has seen the squads.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Dimensions } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { mock } from '@/mock';

import type { PageTab } from './squads-page';
import { useSampleSquads } from './squads-sample';
import { SquadsPage } from './SquadsPage';

function Sample({ tab }: { tab?: PageTab }) {
  const { view, actions } = useSampleSquads(mock.teacher.studySquads);
  return <SquadsPage view={view} actions={actions} startTab={tab} />;
}

const draw = (tab?: PageTab) =>
  render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 1440, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <Sample tab={tab} />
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
    expect(screen.getByLabelText('Moderation, 3 waiting')).toBeTruthy();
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
    expect(await screen.findByLabelText('Moderation, 2 waiting')).toBeTruthy();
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
