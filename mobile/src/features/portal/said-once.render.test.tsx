/** What TalkBack said twice, or never said, on 1 January 2027: figures nobody can press, and a tracker's steps. */
import { render, screen } from '@testing-library/react-native';

import { Steps } from '@/features/school/kit/AdminKit';

import { PremiumTile } from './Premium';

it('reads a figure nobody can press once, with its name, and never as a disabled control', async () => {
  await render(<PremiumTile item={{ label: 'Absent (63%)', value: '5', icon: 'people', tone: 'blue', delta: '2', down: true, caption: 'since Monday' }} />);
  const tile = screen.getByLabelText('Absent (63%), 5, down 2, since Monday');
  expect(tile.props.accessible).toBe(true);
  expect(tile.props.accessibilityState?.disabled).toBeFalsy();
});

it('keeps a figure that opens a page a link', async () => {
  await render(<PremiumTile item={{ label: 'Absent', value: '5', icon: 'people', tone: 'blue', onPress: () => {} }} />);
  expect(screen.getByRole('link', { name: 'Absent 5' })).toBeTruthy();
});

it('says which steps are done, which is now and which are to come', async () => {
  await render(<Steps steps={[{ title: 'Marks' }, { title: 'Approval' }, { title: 'Publish' }]} current={1} done={[0]} />);
  expect(screen.getByLabelText('Step 1, Marks, done')).toBeTruthy();
  expect(screen.getByLabelText('Step 2, Approval, now')).toBeTruthy();
  expect(screen.getByLabelText('Step 3, Publish, to come')).toBeTruthy();
});
