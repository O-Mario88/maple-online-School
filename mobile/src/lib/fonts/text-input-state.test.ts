/** The phone apps use this TextInput in place of React Native's, so what hangs on React Native's hangs on it too. */
import { TextInput as RNTextInput } from 'react-native';

import { TextInput } from './text';

test('knows which box is being typed in', () => {
  expect(TextInput.State).toBe(RNTextInput.State);
  expect(TextInput.State.currentlyFocusedInput).toBeInstanceOf(Function);
});
