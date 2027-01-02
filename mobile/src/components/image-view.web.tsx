/**
 * The image element under Maple's Image on the web: a plain <img> filling a View that takes the
 * page's style. The browser lazy-loads and decodes it, so the first page load doesn't carry
 * expo-image. contentFit and contentPosition become object-fit and object-position.
 */
import type { ImageProps } from 'expo-image';
import { createElement } from 'react';
import { StyleSheet, View } from 'react-native';

import { type ContentFit, type ContentPosition, imageUri, objectFit, objectPosition } from '@/lib/web/img-style';

type ImageViewProps = Pick<ImageProps, 'source' | 'style' | 'testID' | 'onLoad' | 'onError'> & {
  contentFit?: ContentFit;
  contentPosition?: ContentPosition;
  alt?: string;
};

export function ImageView({ source, style, testID, contentFit, contentPosition, alt, onLoad, onError }: ImageViewProps) {
  const uri = imageUri(source);
  return (
    <View style={[s.box, style as object]} testID={testID}>
      {uri
        ? createElement('img', {
            src: uri,
            alt: alt ?? '',
            loading: 'lazy',
            decoding: 'async',
            draggable: false,
            onLoad: onLoad
              ? (e: { currentTarget: HTMLImageElement }) =>
                  onLoad({ cacheType: 'none', source: { url: uri, width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight, mediaType: null } })
              : undefined,
            onError: onError ? () => onError({ error: 'The picture could not be shown.' }) : undefined,
            style: { ...FILL, objectFit: objectFit(contentFit), objectPosition: objectPosition(contentPosition) },
          })
        : null}
    </View>
  );
}

const FILL = { position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block' } as const;

const s = StyleSheet.create({
  box: { overflow: 'hidden' },
});
