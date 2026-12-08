/**
 * Reusable thumbnail uploader for content upload forms:
 * - Books, notes, worksheets and past papers preview & enforce a 3:4 Portrait frame
 * - Videos preview & enforce a 16:9 Landscape frame
 */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { Badge, Button, ErrorText, Type } from '@/components/ui';
import { IconSize, Maple, Radii, Space } from '@/constants/maple';
import { API_URL } from '@/lib/api/client';
import { coverSource } from '@/lib/library/library';
import {
  type ChosenThumbnail,
  readImageMeta,
  THUMBNAIL_ACCEPT,
  thumbnailSpecFor,
  validateThumbnail,
} from '@/lib/library/thumbnail';
import { pickUpload } from '@/lib/pick-file';

interface ThumbnailUploadFieldProps {
  contentType: string;
  value: ChosenThumbnail | null;
  existingCover?: string | null;
  onChange: (next: ChosenThumbnail | null) => void;
}

export function ThumbnailUploadField({
  contentType,
  value,
  existingCover,
  onChange,
}: ThumbnailUploadFieldProps) {
  const [pickError, setPickError] = useState<string | null>(null);
  const spec = thumbnailSpecFor(contentType);
  const orientationError = value
    ? validateThumbnail(contentType, {
        sizeBytes: value.sizeBytes,
        width: value.width,
        height: value.height,
      })
    : null;
  const existingSrc = coverSource(existingCover, API_URL);
  const previewSrc = value ? { uri: value.previewUrl } : existingSrc;

  const choose = async () => {
    setPickError(null);
    if (!pickUpload) {
      setPickError('Thumbnail upload is available on Maple web.');
      return;
    }
    const picked = await pickUpload(THUMBNAIL_ACCEPT);
    if (!picked) return;
    try {
      const meta = await readImageMeta(picked.blob);
      if (value?.previewUrl && typeof URL !== 'undefined') {
        URL.revokeObjectURL(value.previewUrl);
      }
      onChange({
        blob: picked.blob,
        name: picked.name,
        previewUrl: meta.previewUrl,
        width: meta.width,
        height: meta.height,
        sizeBytes: picked.blob.size,
      });
    } catch (e) {
      setPickError(e instanceof Error ? e.message : 'Could not read that thumbnail image.');
    }
  };

  const clear = () => {
    setPickError(null);
    if (value?.previewUrl && typeof URL !== 'undefined') {
      URL.revokeObjectURL(value.previewUrl);
    }
    onChange(null);
  };

  return (
    <View style={st.wrap}>
      <View style={st.head}>
        <Type role="label">Thumbnail</Type>
        <Badge
          label={spec.aspectLabel}
          tone={spec.orientation === 'landscape' ? 'info' : 'neutral'}
        />
      </View>

      <View style={st.row}>
        <View
          style={[
            st.frame,
            { width: spec.previewWidth, height: spec.previewHeight },
            orientationError ? st.frameError : null,
          ]}>
          {previewSrc ? (
            <Image decorative source={previewSrc} style={st.img} contentFit="cover" />
          ) : (
            <View style={st.placeholder}>
              <Icon
                name={spec.orientation === 'landscape' ? 'video' : 'book'}
                size={IconSize.section}
                color={Maple.blue}
              />
              <Type role="meta">{spec.aspectLabel}</Type>
            </View>
          )}
        </View>

        <View style={st.info}>
          <Type role="bodySecondary">{spec.hint}</Type>
          <Type role="meta">{`Recommended: ${spec.recommended} · PNG, JPEG or WebP (max 5 MB)`}</Type>
          {value ? (
            <Type role="meta">{`Selected: ${value.name} (${value.width} × ${value.height} px)`}</Type>
          ) : existingSrc ? (
            <Type role="meta">Current uploaded thumbnail shown on the left.</Type>
          ) : null}
          <View style={st.actions}>
            <Button
              label={previewSrc ? 'Replace Thumbnail' : 'Choose Thumbnail'}
              variant="secondary"
              size="compact"
              icon="image"
              onPress={() => void choose()}
            />
            {value ? (
              <Button label="Remove" variant="tertiary" size="compact" onPress={clear} />
            ) : null}
          </View>
          {orientationError || pickError ? (
            <ErrorText message={orientationError ?? pickError ?? ''} />
          ) : null}
        </View>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  wrap: {
    gap: Space.xs,
    padding: Space.sm,
    borderRadius: Radii.card,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  row: { flexDirection: 'row', alignItems: 'flex-start', flexWrap: 'wrap', gap: Space.md },
  frame: {
    borderRadius: Radii.controlLarge,
    borderWidth: 1,
    borderColor: Maple.blueLine,
    backgroundColor: Maple.blueSoft,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  frameError: { borderColor: Maple.errorText },
  img: { width: '100%', height: '100%' },
  placeholder: { alignItems: 'center', justifyContent: 'center', gap: Space.xxs, padding: Space.xs },
  info: { flex: 1, minWidth: 200, gap: Space.xxs },
  actions: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Space.xs, paddingTop: Space.xxs },
});
