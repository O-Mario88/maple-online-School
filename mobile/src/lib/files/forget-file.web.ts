/** Web: lets go of a file the page made, which the browser otherwise holds for as long as the page is open. */
export function forgetFile(uri: string): void {
  URL.revokeObjectURL(uri);
}
