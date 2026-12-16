/** Web: the browser downloads the file the person asked for. Answers why it couldn't, if it couldn't. */
export async function saveFile(fileName: string, bytes: ArrayBuffer, mimeType: string): Promise<string | undefined> {
  if (typeof document === 'undefined') return 'Downloads need a browser window.';
  const url = URL.createObjectURL(new Blob([bytes], { type: mimeType }));
  try {
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    return undefined;
  } finally {
    URL.revokeObjectURL(url);
  }
}
