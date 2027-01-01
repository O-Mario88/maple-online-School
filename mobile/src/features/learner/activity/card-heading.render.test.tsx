import { render, screen } from '@testing-library/react-native';
import { StyleSheet, View } from 'react-native';

import { PageCard } from './parts';

/** The teacher's squad page put two buttons beside "Members", and on a phone the heading was squeezed to nothing. */
it("keeps room for a card's heading, so wide buttons beside it go to the next line instead", async () => {
  await render(
    <PageCard title="Members" icon="people" aside={<View testID="buttons" />}>
      {null}
    </PageCard>,
  );
  const heading = StyleSheet.flatten(screen.getByText('Members').parent?.props.style);
  expect(heading.minWidth).toBeGreaterThanOrEqual(120);
});
