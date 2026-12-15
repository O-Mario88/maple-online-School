// Babel: Expo's preset, as without this file. Under Jest (NODE_ENV=test) a dynamic import() also becomes a
// require, since Jest's module runner can't load one; Metro keeps import() so the web build loads that code
// as its own script (the video player, the design build's sample reader).
module.exports = function babelConfig(api) {
  const test = api.env('test');
  return {
    presets: ['babel-preset-expo'],
    plugins: test ? ['@babel/plugin-transform-dynamic-import'] : [],
  };
};
