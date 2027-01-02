/** A card's heading beside its button: on a phone the words keep their room and the button goes under them. */
import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { Button, ShellContext } from '@/components/ui';

import { Heading } from './SubjectParts';

const draw = (wide: boolean) =>
  render(
    <ShellContext.Provider value={{ inShell: true, wide }}>
      <Heading title="Senior 1 Mathematics — Assignments" action={<Button label="Global Assignments" onPress={jest.fn()} />} />
    </ShellContext.Provider>,
  );
const words = () => StyleSheet.flatten(screen.getByText('Senior 1 Mathematics — Assignments').props.style);

test('a phone keeps room for the words', async () => {
  await draw(false);
  expect(words()).toMatchObject({ minWidth: 180 });
});

test('a laptop keeps the words and the button on one line', async () => {
  await draw(true);
  expect(words()).toMatchObject({ minWidth: 0 });
});
