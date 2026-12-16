import { Redirect } from 'expo-router';

/**
 * School Community is now part of School Network (docs/school-network.md): a school's own feed,
 * posts, events and partnerships live on its School Network dashboard. Old links land there.
 */
export default function AdminCommunityScreen() {
  return <Redirect href="/network/school" />;
}
