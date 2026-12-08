import { MAX_THUMBNAIL_BYTES, thumbnailSpecFor, validateThumbnail } from './thumbnail';

describe('thumbnailSpecFor', () => {
  it('requires portrait thumbnails for books, notes, worksheets and past papers', () => {
    for (const type of ['textbook', 'notes', 'worksheet', 'mock_exam', 'pdf']) {
      const spec = thumbnailSpecFor(type);
      expect(spec.orientation).toBe('portrait');
      expect(spec.previewHeight).toBeGreaterThan(spec.previewWidth);
    }
  });

  it('requires landscape thumbnails for videos', () => {
    const spec = thumbnailSpecFor('video');
    expect(spec.orientation).toBe('landscape');
    expect(spec.previewWidth).toBeGreaterThan(spec.previewHeight);
  });
});

describe('validateThumbnail', () => {
  it('accepts portrait thumbnails for books and notes and rejects landscape ones', () => {
    expect(validateThumbnail('textbook', { sizeBytes: 120_000, width: 600, height: 800 })).toBeNull();
    expect(validateThumbnail('notes', { sizeBytes: 120_000, width: 600, height: 800 })).toBeNull();
    expect(validateThumbnail('textbook', { sizeBytes: 120_000, width: 1280, height: 720 })).toMatch(/portrait/i);
    expect(validateThumbnail('notes', { sizeBytes: 120_000, width: 800, height: 800 })).toMatch(/portrait/i);
  });

  it('accepts landscape thumbnails for videos and rejects portrait ones', () => {
    expect(validateThumbnail('video', { sizeBytes: 180_000, width: 1280, height: 720 })).toBeNull();
    expect(validateThumbnail('video', { sizeBytes: 180_000, width: 600, height: 800 })).toMatch(/landscape/i);
    expect(validateThumbnail('video', { sizeBytes: 180_000, width: 720, height: 720 })).toMatch(/landscape/i);
  });

  it('rejects thumbnails over 5 MB', () => {
    expect(validateThumbnail('textbook', { sizeBytes: MAX_THUMBNAIL_BYTES + 1, width: 600, height: 800 })).toMatch(/5 MB/i);
  });
});
