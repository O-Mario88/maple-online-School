import { apiLink, resolveApiUrl } from './api-url';

describe('the API address each build uses', () => {
  it('uses the address the build was given', () => {
    expect(resolveApiUrl({ configured: 'https://api.maple.school', platform: 'ios', devHost: '192.168.1.20' })).toBe('https://api.maple.school');
  });

  it('on the web keeps localhost, which is the computer the browser runs on', () => {
    expect(resolveApiUrl({ configured: 'http://localhost:8088', platform: 'web', devHost: '192.168.1.20' })).toBe('http://localhost:8088');
  });

  it('on a phone, simulator or emulator points localhost at the computer running Metro', () => {
    expect(resolveApiUrl({ configured: 'http://localhost:8088', platform: 'ios', devHost: '192.168.1.20' })).toBe('http://192.168.1.20:8088');
    expect(resolveApiUrl({ configured: 'http://127.0.0.1:8088', platform: 'android', devHost: '192.168.1.20' })).toBe('http://192.168.1.20:8088');
  });

  it('without Metro, the Android emulator reaches the computer at 10.0.2.2 and the iOS simulator at localhost', () => {
    expect(resolveApiUrl({ configured: 'http://localhost:8088', platform: 'android', devHost: null })).toBe('http://10.0.2.2:8088');
    expect(resolveApiUrl({ configured: 'http://localhost:8088', platform: 'ios', devHost: null })).toBe('http://localhost:8088');
  });

  it('defaults to the local API on port 8080', () => {
    expect(resolveApiUrl({ configured: undefined, platform: 'web', devHost: null })).toBe('http://localhost:8080');
    expect(resolveApiUrl({ configured: '', platform: 'android', devHost: null })).toBe('http://10.0.2.2:8080');
  });
});

describe('apiLink', () => {
  it("opens a path Maple's API stored against the API's address, and leaves full links alone", () => {
    expect(apiLink('/api/v1/live-sessions/recordings/ab.mp4', 'https://api.maple.school')).toBe('https://api.maple.school/api/v1/live-sessions/recordings/ab.mp4');
    expect(apiLink('https://recordings.example/x.mp4', 'https://api.maple.school')).toBe('https://recordings.example/x.mp4');
    expect(apiLink('//evil.example/x', 'https://api.maple.school')).toBe('//evil.example/x');
  });
});
