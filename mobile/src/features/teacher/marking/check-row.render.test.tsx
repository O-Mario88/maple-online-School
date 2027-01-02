import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { CheckRow } from './marking-parts';

/**
 * "In the squad's chat" and "A video call" stand side by side, each as wide as its words. Words that start from
 * nothing and share out what is left (`flex: 1`) get no width there in the phone apps, so only the circles showed.
 */
it('gives a choice as much room as its words need, beside another choice too', async () => {
  await render(<CheckRow radio label="A video call" checked={false} onChange={() => undefined} />);
  const words = StyleSheet.flatten(screen.getByText('A video call').parent?.props.style);
  expect(words.flex).toBeUndefined();
  expect(words.flexShrink).toBe(1);
});
