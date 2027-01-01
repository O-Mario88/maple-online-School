import { Redirect, useLocalSearchParams } from 'expo-router';

/** Where Shorts were before they became a tab of Video Lessons. An old link still opens the Short it names. */
export default function ShortsScreen() {
  const { short } = useLocalSearchParams<{ short?: string }>();
  return <Redirect href={{ pathname: '/learn/lessons', params: { tab: 'shorts', ...(typeof short === 'string' ? { short } : {}) } }} />;
}
