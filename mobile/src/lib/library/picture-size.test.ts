import { Image } from 'react-native';

import { readImageMeta } from './thumbnail';

it("reads a picture chosen on a phone from its address there, so its shape can be checked before it is sent", async () => {
  const size = jest.spyOn(Image, 'getSize').mockImplementation(((_uri: string, done: (w: number, h: number) => void) => done(600, 800)) as typeof Image.getSize);
  const picture = { uri: 'file:///cache/1/cover.png', type: 'image/png' } as unknown as Blob;
  await expect(readImageMeta(picture)).resolves.toEqual({ previewUrl: 'file:///cache/1/cover.png', width: 600, height: 800 });
  size.mockImplementation(((_uri: string, _done: unknown, failed: (e: Error) => void) => failed(new Error('no'))) as typeof Image.getSize);
  await expect(readImageMeta(picture)).rejects.toThrow('Could not read that image file.');
});
