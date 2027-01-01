/** A chosen file's address on the phone; nothing for a browser's file, which is its bytes. */
export function deviceAddress(blob: Blob): string | undefined {
  const { uri } = blob as Blob & { uri?: unknown };
  return typeof uri === 'string' ? uri : undefined;
}

/** Puts a chosen file (pick-file.ts) in a form. The phone apps send a file by its address, a browser by its bytes. */
export function addFile(form: FormData, field: string, blob: Blob, name: string): void {
  const uri = deviceAddress(blob);
  if (uri === undefined) form.append(field, blob, name);
  else form.append(field, { uri, name, type: blob.type || 'application/octet-stream' } as unknown as Blob);
}
