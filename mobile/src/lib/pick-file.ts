/** A chosen file's bytes and name. */
export interface PickedFile {
  blob: Blob;
  name: string;
}

/** Choosing a file to upload is web-only too, for the same reason. */
export const pickUpload: ((accept: string) => Promise<PickedFile | null>) | undefined = undefined;
