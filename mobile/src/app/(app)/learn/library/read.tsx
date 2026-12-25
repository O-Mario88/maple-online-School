import { Redirect } from 'expo-router';

/** The first reader link (`/learn/library/read`) named no book, so it opens the learner's own library to pick one. */
export default function BookReaderRedirect() {
  return <Redirect href="/learn/library" />;
}
