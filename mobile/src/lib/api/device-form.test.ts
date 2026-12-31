import { deviceForm } from './device-form';

const mockFiles: Record<string, Uint8Array> = {};
jest.mock('expo-file-system', () => ({
  File: class {
    readonly uri: string;
    constructor(uri: string) {
      this.uri = uri;
    }
    async bytes() {
      const bytes = mockFiles[this.uri];
      if (!bytes) throw new Error('gone');
      return bytes;
    }
  },
}));

// The phone's own form and request, not the ones Node gives the tests.
const node = { FormData: globalThis.FormData, Request: globalThis.Request };
beforeAll(() => {
  const phoneForm = jest.requireActual<{ default: typeof FormData }>('react-native/Libraries/Network/FormData').default;
  Object.assign(globalThis, { FormData: phoneForm, Request: jest.requireActual<{ Request: typeof Request }>('whatwg-fetch').Request });
});
afterAll(() => {
  Object.assign(globalThis, node);
});

const words = (bytes: Uint8Array) => new TextDecoder().decode(bytes);
const post = (body: BodyInit) => new Request('http://api.test/files/', { method: 'POST', body });

describe('deviceForm, what a phone sends when a form carries a file', () => {
  beforeEach(() => {
    mockFiles['file:///cache/a.jpg'] = new TextEncoder().encode('PICTURE');
  });

  it('writes the fields and the file by the name it has on the device', async () => {
    const form = new FormData();
    form.append('place', 'task:1');
    form.append('file', { uri: 'file:///cache/a.jpg', name: 'my "first" page ñ.jpg', type: 'image/jpeg' } as unknown as Blob);

    // As the session sends it on: made again with the person's sign-in.
    const sent = await deviceForm(new Request(post(form), { headers: new Headers({ Authorization: 'Bearer x' }) }));

    const boundary = /^multipart\/form-data; boundary=(\S+)$/.exec(sent?.contentType ?? '')?.[1];
    expect(boundary).toBeTruthy();
    expect(words(sent?.body ?? new Uint8Array())).toBe(
      [
        `--${boundary}`,
        'Content-Disposition: form-data; name="place"',
        '',
        'task:1',
        `--${boundary}`,
        'Content-Disposition: form-data; name="file"; filename="my %22first%22 page ñ.jpg"',
        'Content-Type: image/jpeg',
        '',
        'PICTURE',
        `--${boundary}--`,
        '',
      ].join('\r\n'),
    );
  });

  it('never lets a file name or a type add a line of its own', async () => {
    const form = new FormData();
    form.append('file', { uri: 'file:///cache/a.jpg', name: 'a\r\nX: 1.jpg', type: 'image/jpeg\r\nX: 2' } as unknown as Blob);
    expect(words((await deviceForm(post(form)))?.body ?? new Uint8Array())).not.toMatch(/^X: /m);
  });

  it('says so when the file has gone from the device', async () => {
    const form = new FormData();
    form.append('file', { uri: 'file:///cache/gone.jpg', name: 'gone.jpg', type: 'image/jpeg' } as unknown as Blob);
    await expect(deviceForm(post(form))).rejects.toThrow('That file could not be read. Choose it again.');
  });

  it('leaves every other request as it is', async () => {
    expect(await deviceForm(new Request('http://api.test/me/'))).toBeNull();
    expect(await deviceForm(post(JSON.stringify({ a: 1 })))).toBeNull();
  });
});
