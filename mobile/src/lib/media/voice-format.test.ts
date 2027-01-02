/** What a voice is recorded as: a browser's recording must play on a phone as well. */
import { voiceFormat } from './voice-format';

const AAC = 'audio/mp4;codecs=mp4a.40.2';

it('records AAC in MP4 in a browser that can, because an iPhone cannot play WebM', () => {
  expect(voiceFormat('web', () => true)).toEqual({ mimeType: AAC, type: 'audio/mp4', ending: 'm4a' });
  expect(voiceFormat('web', (t) => t === AAC)).toEqual({ mimeType: AAC, type: 'audio/mp4', ending: 'm4a' });
});

it('never settles for MP4 with another sound inside, which an iPhone cannot play either', () => {
  expect(voiceFormat('web', (t) => t !== AAC)).toEqual({ mimeType: 'audio/webm', type: 'audio/webm', ending: 'webm' });
});

it('records what the phone apps always have', () => {
  for (const os of ['ios', 'android']) expect(voiceFormat(os, () => false)).toMatchObject({ type: 'audio/mp4', ending: 'm4a' });
});

it('is ready where there is no recorder at all, as when the server draws the page', () => {
  expect(voiceFormat('web')).toMatchObject({ ending: 'webm' });
});
