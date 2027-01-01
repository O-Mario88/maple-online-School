import { render, screen } from '@testing-library/react-native';
import fs from 'fs';
import path from 'path';
import { Text } from 'react-native';

import { InFront } from '@/lib/media/front';

import { sourceFiles, SRC } from '../../../test/shipped-files';
import { Modal } from './Modal';

const page = (front: boolean, visible?: boolean) => (
  <InFront value={front}>
    <Modal transparent visible={visible}>
      <Text>Create Assignment</Text>
    </Modal>
  </InFront>
);

// A page stays open under the next one. Its pop-up did too, over whatever page a notice or link opened (1 Jan 2027).
test('a pop-up goes with its page when another page comes in front, and is back when the page is', async () => {
  await render(page(true));
  expect(screen.getByText('Create Assignment')).toBeTruthy();
  await screen.rerender(page(false));
  expect(screen.queryByText('Create Assignment')).toBeNull();
  await screen.rerender(page(true));
  expect(screen.getByText('Create Assignment')).toBeTruthy();
});

test('a closed pop-up stays closed', async () => {
  await render(page(true, false));
  expect(screen.queryByText('Create Assignment')).toBeNull();
});

test('every pop-up is the shared one', () => {
  const own = sourceFiles()
    .map((file) => ({ name: path.relative(SRC, file), text: fs.readFileSync(file, 'utf8') }))
    .filter(({ name, text }) => name !== 'components/ui/Modal.tsx' && /import \{[^}]*\bModal\b[^}]*\} from 'react-native'/.test(text));
  expect(own.map((f) => f.name)).toEqual([]);
});
