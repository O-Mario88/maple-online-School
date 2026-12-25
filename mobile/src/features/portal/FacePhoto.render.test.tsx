import { render, screen } from '@testing-library/react-native';

import { FacePhoto } from './FacePhoto';
import { Avatar } from './PortalParts';

jest.mock('@/components/picture', () => {
  const { View } = jest.requireActual('react-native');
  return { Image: ({ source }: { source: unknown }) => <View testID="photo" accessibilityLabel={JSON.stringify(source)} /> };
});

const hidden = { includeHiddenElements: true };

describe('a person in the parent and school portals', () => {
  it('shows their own photo', async () => {
    await render(<FacePhoto source={{ uri: 'https://maple/photo/5' }} name="Irene Independent" size={40} />);
    expect(screen.getByTestId('photo', hidden).props.accessibilityLabel).toContain('/photo/5');
    expect(screen.queryByText('I', hidden)).toBeNull();
  });

  it('shows their initial when they have no photo, never someone else’s', async () => {
    await render(<Avatar source={undefined} name=" irene Independent" size={64} badge="check" />);
    expect(screen.getByText('I', hidden)).toBeTruthy();
    expect(screen.queryByTestId('photo', hidden)).toBeNull();
  });
});
