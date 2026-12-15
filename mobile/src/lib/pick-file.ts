/** The native apps can't open files yet (no document picker), so attaching is web-only for now. */
export const pickFile: (() => Promise<string | null>) | undefined = undefined;

/** A chosen file's bytes and name. */
export interface PickedFile {
  blob: Blob;
  name: string;
}

/** Choosing a file to upload is web-only too, for the same reason. */
export const pickUpload: ((accept: string) => Promise<PickedFile | null>) | undefined = undefined;
