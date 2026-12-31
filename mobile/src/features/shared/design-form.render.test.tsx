import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { FormRow, Input, TextArea } from './DesignForm';

const box = (label: string) => StyleSheet.flatten(screen.getByLabelText(label).parent!.props.style);

test('a field on its own is as tall as its label and box, and shares the width only in a row', async () => {
  await render(
    <>
      <Input label="Alone" />
      <TextArea label="Words" />
      <FormRow>
        <Input label="Starts" />
        <Input label="Ends" />
      </FormRow>
    </>,
  );
  for (const label of ['Alone', 'Words']) expect(box(label).flexBasis).toBeUndefined();
  for (const label of ['Starts', 'Ends']) expect(box(label)).toMatchObject({ flexGrow: 1, flexBasis: 200 });
});
