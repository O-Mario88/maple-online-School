import { imageUri, objectFit, objectPosition } from './img-style';

describe('the web image reads expo-image props', () => {
  it('finds the URL in a string, a bundled asset object or a list of sources', () => {
    expect(imageUri('https://maple.school/a.jpg')).toBe('https://maple.school/a.jpg');
    expect(imageUri({ uri: '/assets/cover.png', width: 10, height: 10 })).toBe('/assets/cover.png');
    expect(imageUri([{ uri: '/one.png' }, { uri: '/two.png' }])).toBe('/one.png');
  });

  it('has nothing to load for an empty, missing or native-only source', () => {
    expect(imageUri('')).toBeUndefined();
    expect(imageUri(null)).toBeUndefined();
    expect(imageUri(12)).toBeUndefined();
    expect(imageUri({})).toBeUndefined();
  });

  it('covers its box unless told otherwise, like expo-image', () => {
    expect(objectFit(undefined)).toBe('cover');
    expect(objectFit('contain')).toBe('contain');
  });

  it('passes keyword positions through and centres by default', () => {
    expect(objectPosition(undefined)).toBe('center');
    expect(objectPosition('top')).toBe('top');
    expect(objectPosition('top left')).toBe('top left');
  });

  it('turns offset positions into CSS, left/top first', () => {
    expect(objectPosition({ top: '13%', left: '50%' })).toBe('50% 13%');
    expect(objectPosition({ right: 8 })).toBe('right 8px center');
    expect(objectPosition({ bottom: 0 })).toBe('center bottom 0px');
  });
});
