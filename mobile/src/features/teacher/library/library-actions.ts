/** What the Resource Library's controls do on the Go API; without them the sample's controls only show a note. */
import type { PaperClass, PaperUpload } from '@/features/teacher/papers/paper-upload';
import type { PickedFile } from '@/lib/pick-file';
import type { ChosenThumbnail } from '@/lib/library/thumbnail';

import type { LibraryFileCard } from './library-data';

export type LibraryUploadType = 'textbook' | 'notes' | 'video' | 'worksheet' | 'mock_exam';

export interface LibraryUploadForm {
  title: string;
  type: LibraryUploadType;
  thumbnail: ChosenThumbnail | null;
  paper?: PaperUpload;
}

export interface TeacherLibraryLive {
  openSection: (id: string) => void;
  openCrumb: (index: number) => void;
  openFolder: (id: string) => void;
  openCollection: (id: string) => void;
  openTrash: () => void;
  selectFile: (id: string) => void;
  newFolder: () => void;
  newCollection: () => void;
  /** Picks the file and uploads it; resolves to a problem to show, or null when it is done or cancelled. */
  upload: (u: LibraryUploadForm) => Promise<string | null>;
  /** The teacher's classes a past paper can be for; one uploaded with none stays in the library. */
  paperClasses: readonly PaperClass[];
  open: (id: string) => void;
  download: (id: string) => void;
  share: () => void;
  openVersion: (version: number) => void;
  addVersion: () => void;
  /** Where a file is given to the whole school, or to every Maple learner. */
  libraryReview: () => void;
  more: () => void;
  upgradeStorage: () => void;
  favorite: (file: LibraryFileCard, on: boolean) => void;
  /** Keeps the front this device drew for one of the teacher's own files. */
  saveFront: (file: LibraryFileCard, front: PickedFile) => Promise<void>;
}
