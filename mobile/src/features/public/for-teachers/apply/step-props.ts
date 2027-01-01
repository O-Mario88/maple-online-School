/** What every step of the teacher application is given by the page that holds the answers. */
import type { Answers, Application, DocumentKind } from './application';

export interface Uploads {
  /** Opens the file chooser for a document; undefined once the application can't be changed. */
  pick?: (kind: DocumentKind) => void;
  /** Opens the file chooser for the profile photo; undefined once the application can't be changed. */
  pickPhoto?: () => void;
  /** The kind of document being uploaded, or 'photo', or null. */
  busy: DocumentKind | 'photo' | null;
  remove: (id: string) => void;
}

export interface StepProps {
  answers: Answers;
  /** Changes some answers; the answers given are left as they were. */
  change: (patch: Partial<Answers>) => void;
  application: Application;
  uploads: Uploads;
  wide: boolean;
}
