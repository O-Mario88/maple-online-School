import { File } from 'expo-file-system';

/** A file on the device, as React Native names it in a form. */
interface DeviceFile {
  readonly uri: string;
  readonly name?: string;
  readonly type?: string;
}

type FormValue = string | DeviceFile | Blob;

const FILE_GONE = 'That file could not be read. Choose it again.';
const BOUNDARY_LETTERS = 24;

/** The form a request was made with. React Native's Request keeps it only here. */
function formOf(request: Request): FormData | null {
  const body = (request as { _bodyInit?: unknown })._bodyInit;
  return body instanceof FormData ? body : null;
}

const newBoundary = () => `----Maple${Array.from({ length: BOUNDARY_LETTERS }, () => Math.floor(Math.random() * 36).toString(36)).join('')}`;

/** As browsers write a name in a form: nothing in it can end the quotes or start a line of its own. */
const quoted = (name: string) => name.replace(/\r/g, '%0D').replace(/\n/g, '%0A').replace(/"/g, '%22');

const isDeviceFile = (value: FormValue): value is DeviceFile => typeof value === 'object' && typeof (value as DeviceFile).uri === 'string';

async function bytesOf(value: FormValue, encoder: TextEncoder): Promise<Uint8Array> {
  if (typeof value === 'string') return encoder.encode(value);
  if (!isDeviceFile(value)) return new Uint8Array(await new Response(value).arrayBuffer());
  try {
    return await new File(value.uri).bytes();
  } catch {
    throw new Error(FILE_GONE);
  }
}

function headOf(field: string, value: FormValue): string {
  const place = `Content-Disposition: form-data; name="${quoted(field)}"`;
  if (typeof value === 'string') return `${place}\r\n\r\n`;
  const { name, type } = value as { name?: string; type?: string };
  const kind = type?.replace(/[\r\n].*/s, '') || 'application/octet-stream';
  return `${place}; filename="${quoted(name ?? 'file')}"\r\nContent-Type: ${kind}\r\n\r\n`;
}

function joined(pieces: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
  const all = new Uint8Array(pieces.reduce((sum, p) => sum + p.length, 0));
  pieces.reduce((at, p) => {
    all.set(p, at);
    return at + p.length;
  }, 0);
  return all;
}

/**
 * The phone apps: a request's form written out as it is sent, with each file read from the device, or null when the
 * request carries no form. Expo's fetch takes no file by its address ("Unsupported FormDataPart implementation"), and
 * writes a file's name as an address, so "my page.jpg" would reach the teacher as "my%20page.jpg".
 */
export async function deviceForm(request: Request): Promise<{ body: Uint8Array<ArrayBuffer>; contentType: string } | null> {
  const form = formOf(request);
  if (!form) return null;
  const boundary = newBoundary();
  const encoder = new TextEncoder();
  const parts = (form as unknown as { _parts: readonly (readonly [string, FormValue])[] })._parts;
  const pieces = await Promise.all(parts.map(async ([field, value]) => [encoder.encode(`--${boundary}\r\n${headOf(field, value)}`), await bytesOf(value, encoder), encoder.encode('\r\n')]));
  return { body: joined([...pieces.flat(), encoder.encode(`--${boundary}--\r\n`)]), contentType: `multipart/form-data; boundary=${boundary}` };
}
