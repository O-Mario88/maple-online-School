// Metro config: Expo's defaults, plus five resolver rules and one for how pages are cut into files.
//
// 1. Mock data stays out of deployment builds. Expo only inlines EXPO_PUBLIC_*
//    variables that are set, so with EXPO_PUBLIC_MOCK_DATA and EXPO_PUBLIC_DESIGN_DATA
//    unset the `require('@/mock')` in src/lib/mock.ts survives minification and would
//    bundle every fixture. Here the bundler resolves `@/mock` to an empty module unless
//    one of them is 'true'. `npm run check:no-mock` proves it.
//
// 2. Inter is the app's font on every device. The app's own `import … from 'react-native'`
//    (in src/) resolves to src/lib/fonts/react-native.js, which is React Native with a Text
//    and TextInput that start in Inter and take Maple's heading, subheading and body weights.
//    On the web, Expo rewrites `import { Text } from 'react-native'` into react-native-web's own
//    Text and TextInput files, so those two land on small files that re-export the same wrappers.
//    Libraries in node_modules, and the files in src/lib/fonts, get React Native untouched.
//
// 3. On the web, Lucide icons are drawn as plain DOM <svg> (src/components/lucide-dom-icon.tsx)
//    instead of through react-native-svg, which keeps react-native-svg off the first page load.
//    iOS and Android keep lucide-react-native's own Icon.
//
// 4. On the web, react-native-web's prop filter (modules/pick) resolves to src/lib/web/pick.js, which
//    first turns each element's accessibilityState into the ARIA attributes its role allows. Without it,
//    react-native-web 0.21 drops accessibilityState, so no radio is "checked" and no tab "selected" for
//    screen readers. iOS and Android read accessibilityState themselves.
//
// 5. On the web, react-native-web's own older copy of @react-native/normalize-colors resolves to the one the rest of
//    the app uses, which reads every colour the older one does, so a page's first load carries it once (2.5 KB).
//
// 6. A page drawn inside the phone apps (a 'use dom' file: the book reader) is written as one script. Expo renames an
//    embedded page's scripts for iOS and Android without renaming what they load, so a page cut into several could not
//    be built, and the whole app with it. `npm run check:phones` builds both.
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
// With EXPO_PUBLIC_DESIGN_SOURCE=database (npm run web:design-db) the sample pages come from the local
// design database, so the bundle leaves the fixtures out too, which proves every page draws from it.
const designFromDatabase = process.env.EXPO_PUBLIC_DESIGN_SOURCE === 'database' && process.env.EXPO_PUBLIC_MOCK_DATA !== 'true';
const mockEnabled = process.env.EXPO_PUBLIC_MOCK_DATA === 'true' || (process.env.EXPO_PUBLIC_DESIGN_DATA === 'true' && !designFromDatabase);
const SRC = path.join(__dirname, 'src') + path.sep;
const FONTS = path.join(__dirname, 'src', 'lib', 'fonts');
const TYPE_SHIM = path.join(FONTS, 'react-native.js');
const WEB_TEXT = {
  'react-native-web/dist/exports/Text': path.join(FONTS, 'web-text.tsx'),
  'react-native-web/dist/exports/TextInput': path.join(FONTS, 'web-text-input.tsx'),
};

const LUCIDE_FACTORY = path.join('lucide-react-native', 'dist', 'esm', 'createLucideIcon.mjs');
const LUCIDE_DOM_ICON = path.join(__dirname, 'src', 'components', 'lucide-dom-icon.tsx');

const RNW_DIST = path.join('react-native-web', 'dist') + path.sep;
const COLORS = '@react-native/normalize-colors';
const ONE_COLORS = require.resolve(COLORS, { paths: [__dirname] });
const WEB_PICK = path.join(__dirname, 'src', 'lib', 'web', 'pick.js');

const upstream = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const resolve = upstream ?? context.resolveRequest;
  if (!mockEnabled && (moduleName === '@/mock' || moduleName.startsWith('@/mock/'))) {
    return { type: 'empty' };
  }
  const origin = context.originModulePath;
  const appCode = origin.startsWith(SRC) && !origin.startsWith(FONTS);
  if (appCode && (moduleName === 'react-native' || moduleName === 'react-native-web')) {
    return resolve(context, TYPE_SHIM, platform);
  }
  if (appCode && WEB_TEXT[moduleName]) {
    return resolve(context, WEB_TEXT[moduleName], platform);
  }
  if (platform === 'web' && moduleName === './Icon.mjs' && origin.endsWith(LUCIDE_FACTORY)) {
    return resolve(context, LUCIDE_DOM_ICON, platform);
  }
  if (platform === 'web' && moduleName.endsWith('/modules/pick') && origin.includes(RNW_DIST)) {
    return resolve(context, WEB_PICK, platform);
  }
  if (platform === 'web' && moduleName === COLORS && origin.includes(RNW_DIST)) {
    return resolve(context, ONE_COLORS, platform);
  }
  return resolve(context, moduleName, platform);
};

/**
 * Numbers a page build's modules by their path. Expo numbers them as they are resolved, so timing decided the order
 * they are written in, and the first load came out up to 5 KB heavier from the very same modules. By path, files of
 * one package sit together, which also compresses best.
 */
const numberedByPath = (graph) => {
  const ids = new Map([...graph.dependencies.keys()].sort().map((module, i) => [module, i]));
  return (module) => {
    if (!ids.has(module)) ids.set(module, ids.size);
    return ids.get(module);
  };
};

const serialize = config.serializer.customSerializer;
config.serializer.customSerializer = (entry, preModules, graph, options) => {
  const { dev, platform, customTransformOptions } = graph.transformOptions;
  const embedded = customTransformOptions?.dom != null;
  const page = platform === 'web' && !dev && !embedded && (customTransformOptions?.environment ?? 'client') === 'client';
  return serialize(entry, preModules, graph, {
    ...options,
    ...(page ? { createModuleId: numberedByPath(graph) } : {}),
    ...(embedded && options.serializerOptions ? { serializerOptions: { ...options.serializerOptions, splitChunks: false } } : {}),
  });
};

module.exports = config;
