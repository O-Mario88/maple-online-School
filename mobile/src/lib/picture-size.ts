import { Image } from 'react-native';

/** The width and height of a picture on this phone, from its address. It draws nothing. */
export function pictureSize(uri: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    Image.getSize(uri, (width, height) => resolve({ width, height }), reject);
  });
}
