// The app's entry: Expo Router's own, then the root layout.
//
// Every page draws inside the root layout (src/app/_layout.tsx), so the code it needs (the icon set, the data
// client, the shared controls) is on every page's first load whatever happens. Named here, that code rides in the
// first script. Left to the router's lazy route table, it is cut into about twenty small files that each of the
// 200 routes then has to list by name, which cost every first load about 8 KB gzipped and 13 more requests.
// The price: this script changes with every release, so a returning visitor fetches the layout's code again.
// npm run check:bundle weighs the result. iOS and Android bundle one file either way.
import 'expo-router/entry';
import './src/app/_layout';
