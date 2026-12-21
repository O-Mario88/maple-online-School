import { Redirect } from 'expo-router';

/** The old address for setting work, kept for links already saved: the builder asks which classes it is for. */
export default function NewAssignmentScreen() {
  return <Redirect href="/teach/assignments/new" />;
}
