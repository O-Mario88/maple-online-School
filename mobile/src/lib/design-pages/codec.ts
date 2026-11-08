/**
 * The sample pages' data as JSON for the local design database, and back. `npm run db:design`
 * encodes the design build's sample data (src/mock) and stores it; the app on the design database
 * loads it from the API and decodes it (lib/design-pages/store.ts), so every sample page draws its
 * exact look from the database.
 *
 * Plain JSON would lose four things the sample data holds, so they are written as tagged objects:
 * images ({ $asset: path in the project }, served from the database), maps ({ $map: entries }),
 * dates ({ $date: ISO time }) and patterns ({ $regexp: [source, flags] }). Functions (the fake
 * API's helpers, used only by the offline design build) are left out.
 */
const ASSET = '$asset';
const MAP = '$map';
const DATE = '$date';
const REGEXP = '$regexp';

export interface Encoded {
  value: unknown;
  /** Every image path, once each. */
  assets: string[];
  /** Where functions were left out, e.g. "shared.mockApiFetch". */
  dropped: string[];
}

/** Encodes sample data. `assetPath` names a bundled image by its path, or says it isn't one (null). */
export function encodeSample(data: unknown, assetPath: (value: object) => string | null): Encoded {
  const assets = new Set<string>();
  const dropped: string[] = [];
  const open = new Set<unknown>();

  const encode = (v: unknown, at: string): unknown => {
    if (typeof v === 'function') {
      dropped.push(at);
      return undefined;
    }
    if (v === null || typeof v !== 'object') return v;
    if (v instanceof Date) return { [DATE]: v.toISOString() };
    if (v instanceof RegExp) return { [REGEXP]: [v.source, v.flags] };
    const path = assetPath(v);
    if (path !== null) {
      assets.add(path);
      return { [ASSET]: path };
    }
    if (open.has(v)) throw new Error(`The sample data loops back on itself at ${at}`);
    open.add(v);
    let out: unknown;
    if (v instanceof Map) out = { [MAP]: [...v].map(([k, x], i) => [encode(k, `${at}.<key ${i}>`), encode(x, `${at}.<${i}>`)]) };
    else if (Array.isArray(v)) out = v.map((x, i) => encode(x, `${at}.${i}`));
    else {
      const entries = Object.entries(v)
        .map(([k, x]) => [k, encode(x, at ? `${at}.${k}` : k)] as const)
        .filter(([, x]) => x !== undefined);
      out = Object.fromEntries(entries);
    }
    open.delete(v);
    return out;
  };

  return { value: encode(data, ''), assets: [...assets], dropped };
}

const tagged = (v: Record<string, unknown>, tag: string) => Object.keys(v).length === 1 && tag in v;

/** Decodes stored sample data. `asset` gives the image source for a path (called once per path, so one image is one object). */
export function decodeSample(data: unknown, asset: (path: string) => unknown): unknown {
  const images = new Map<string, unknown>();
  const image = (path: string) => {
    if (!images.has(path)) images.set(path, asset(path));
    return images.get(path);
  };
  const decode = (v: unknown): unknown => {
    if (v === null || typeof v !== 'object') return v;
    if (Array.isArray(v)) return v.map(decode);
    const o = v as Record<string, unknown>;
    if (tagged(o, ASSET)) return image(String(o[ASSET]));
    if (tagged(o, DATE)) return new Date(String(o[DATE]));
    if (tagged(o, REGEXP)) {
      const [source, flags] = o[REGEXP] as [string, string];
      return new RegExp(source, flags);
    }
    if (tagged(o, MAP)) return new Map((o[MAP] as [unknown, unknown][]).map(([k, x]) => [decode(k), decode(x)]));
    return Object.fromEntries(Object.entries(o).map(([k, x]) => [k, decode(x)]));
  };
  return decode(data);
}
