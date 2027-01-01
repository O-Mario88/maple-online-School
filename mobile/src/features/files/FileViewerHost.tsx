/** Shows the file an Open button asked for (open-file.ts), over the page it was asked from. The viewer's code loads then. */
import { usePathname } from 'expo-router';
import { lazy, Suspense, useEffect, useState, useSyncExternalStore } from 'react';

import { closeFiles, hostFiles, isFileHost, openedFiles, subscribeFiles } from './open-file';

const FileViewer = lazy(() => import('./FileViewer').then((m) => ({ default: m.FileViewer })));
const none = () => null;

export function FileViewerHost() {
  const path = usePathname();
  const [me] = useState(() => Symbol('files'));
  useEffect(() => hostFiles(me), [me]);
  const mine = useSyncExternalStore(subscribeFiles, () => isFileHost(me), () => false);
  const opened = useSyncExternalStore(subscribeFiles, openedFiles, none);
  // Another page, or signing out, closes it: nobody else on this device finds the work open.
  useEffect(() => closeFiles, [path]);
  if (!opened || !mine) return null;
  return (
    <Suspense fallback={null}>
      <FileViewer key={opened.files[opened.at].path} {...opened} onClose={closeFiles} />
    </Suspense>
  );
}
