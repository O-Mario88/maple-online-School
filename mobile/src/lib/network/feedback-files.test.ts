import { canSend, MAX_FEEDBACK_FILES, toAttachments, withFile, withoutFile } from './feedback-files';
import type { FeedbackFile } from './review';

const voice: FeedbackFile = { kind: 'voice', media: 'm1', name: '', url: 'blob:1', contentType: 'audio/mp4', durationMs: 12_400 };
const sheet: FeedbackFile = { kind: 'file', media: 'm2', name: 'Leaf notes.pdf', url: 'file:///n.pdf', contentType: 'application/pdf', durationMs: null };

describe('voice notes and files waiting to go with feedback', () => {
  it('sends each as the API takes it', () => {
    expect(toAttachments([voice, sheet])).toEqual([
      { media: 'm1', kind: 'voice', name: '', duration_ms: 12_400 },
      { media: 'm2', kind: 'file', name: 'Leaf notes.pdf', duration_ms: null },
    ]);
  });

  it('can send words, a voice note or a file, but not nothing', () => {
    expect(canSend('  ', [])).toBe(false);
    expect(canSend('Well explained.', [])).toBe(true);
    expect(canSend('', [voice])).toBe(true);
  });

  it('keeps one voice note, replacing an earlier one, and at most four in all', () => {
    const again = { ...voice, media: 'm3' };
    expect(withFile([voice, sheet], again).map((f) => f.media)).toEqual(['m2', 'm3']);
    const many = [1, 2, 3, 4].map((n) => ({ ...sheet, media: `f${n}` }));
    expect(withFile(many, { ...sheet, media: 'f5' })).toHaveLength(MAX_FEEDBACK_FILES);
    expect(withoutFile([voice, sheet], 'm1')).toEqual([sheet]);
  });
});
