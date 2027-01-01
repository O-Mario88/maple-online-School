import { deviceAddress } from '@/lib/form-file';
import { pictureSize } from '@/lib/picture-size';

/**
 * Thumbnail upload rules shared across all content upload forms:
 * - Books, textbooks, class notes, worksheets and past papers require PORTRAIT thumbnails (3:4, height > width).
 * - Videos require LANDSCAPE thumbnails (16:9, width > height).
 */
export type ThumbnailOrientation = 'portrait' | 'landscape';

export interface ThumbnailSpec {
  readonly orientation: ThumbnailOrientation;
  readonly aspectLabel: string;
  readonly recommended: string;
  readonly hint: string;
  readonly previewWidth: number;
  readonly previewHeight: number;
}

export const MAX_THUMBNAIL_BYTES = 5 * 1024 * 1024;
export const THUMBNAIL_ACCEPT = 'image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp';

const LANDSCAPE_SPEC: ThumbnailSpec = {
  orientation: 'landscape',
  aspectLabel: '16:9 Landscape',
  recommended: '1280 × 720 px',
  hint: 'Videos require a landscape thumbnail (wider than tall, e.g. 16:9).',
  previewWidth: 176,
  previewHeight: 99,
};

const PORTRAIT_SPEC: ThumbnailSpec = {
  orientation: 'portrait',
  aspectLabel: '3:4 Portrait',
  recommended: '600 × 800 px',
  hint: 'Books, notes and study documents require a portrait thumbnail (taller than wide, e.g. 3:4).',
  previewWidth: 96,
  previewHeight: 128,
};

/** Returns the required thumbnail orientation and preview dimensions for a content type. */
export function thumbnailSpecFor(contentType: string): ThumbnailSpec {
  return contentType === 'video' ? LANDSCAPE_SPEC : PORTRAIT_SPEC;
}

export interface ThumbnailMeta {
  readonly sizeBytes: number;
  readonly width: number;
  readonly height: number;
}

/** Validates thumbnail file size and orientation against the selected content type. */
export function validateThumbnail(contentType: string, meta: ThumbnailMeta): string | null {
  if (meta.sizeBytes > MAX_THUMBNAIL_BYTES) {
    return 'Thumbnails can be up to 5 MB.';
  }
  if (meta.width <= 0 || meta.height <= 0) {
    return 'Could not read that image. Choose a PNG, JPEG or WebP thumbnail.';
  }
  const spec = thumbnailSpecFor(contentType);
  if (spec.orientation === 'landscape' && meta.width <= meta.height) {
    return `${spec.hint} Selected image is ${meta.width} × ${meta.height} px.`;
  }
  if (spec.orientation === 'portrait' && meta.height <= meta.width) {
    return `${spec.hint} Selected image is ${meta.width} × ${meta.height} px.`;
  }
  return null;
}

export interface ChosenThumbnail {
  readonly blob: Blob;
  readonly name: string;
  readonly previewUrl: string;
  readonly width: number;
  readonly height: number;
  readonly sizeBytes: number;
}

/** A picked picture's own width and height, and an address to show it from while it is chosen. */
export function readImageMeta(blob: Blob): Promise<{ previewUrl: string; width: number; height: number }> {
  const onPhone = deviceAddress(blob);
  if (onPhone !== undefined) {
    return pictureSize(onPhone).then(
      (size) => ({ previewUrl: onPhone, ...size }),
      () => Promise.reject(new Error('Could not read that image file.')),
    );
  }
  return new Promise((resolve, reject) => {
    if (typeof URL === 'undefined' || typeof window === 'undefined' || typeof window.Image === 'undefined') {
      reject(new Error('Image preview is not available on this device.'));
      return;
    }
    const previewUrl = URL.createObjectURL(blob);
    const img = new window.Image();
    img.onload = () => resolve({ previewUrl, width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => {
      URL.revokeObjectURL(previewUrl);
      reject(new Error('Could not read that image file.'));
    };
    img.src = previewUrl;
  });
}
