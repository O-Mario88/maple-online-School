import { render } from '@testing-library/react-native';
import type { ReactElement } from 'react';

import { ImageView } from './image-view.web';

/** The <img> the web's picture draws; the test renderer keeps it as a plain element. */
async function picture(el: ReactElement) {
  const view = await render(el);
  const json = view.toJSON() as unknown as { children: { type: string; props: Record<string, (e?: unknown) => void> }[] };
  return json.children[0];
}

it('tells a page the size of a picture once it is shown, and when it can’t be', async () => {
  const onLoad = jest.fn();
  const onError = jest.fn();
  const img = await picture(<ImageView source={{ uri: 'http://api.test/front' }} onLoad={onLoad} onError={onError} />);
  expect(img.type).toBe('img');
  img.props.onLoad({ currentTarget: { naturalWidth: 480, naturalHeight: 339 } });
  expect(onLoad).toHaveBeenCalledWith(expect.objectContaining({ source: expect.objectContaining({ width: 480, height: 339 }) }));
  img.props.onError();
  expect(onError).toHaveBeenCalledTimes(1);
});
