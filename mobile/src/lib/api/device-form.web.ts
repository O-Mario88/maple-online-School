/** Browsers send forms with files themselves. The phone apps: lib/api/device-form.ts. */
export async function deviceForm(_request: Request): Promise<{ body: Uint8Array<ArrayBuffer>; contentType: string } | null> {
  return null;
}
