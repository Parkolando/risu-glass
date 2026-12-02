const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
const emptyShim = path.resolve(__dirname, 'src/shims/nodeEmptyShim.js');

config.resolver.extraNodeModules = {
  ...(config.resolver.extraNodeModules || {}),
  os: emptyShim,
  fs: emptyShim,
  path: emptyShim,
  child_process: emptyShim,
  tmp: emptyShim,
  'readline-sync': emptyShim,
  crypto: emptyShim,
};

module.exports = config;
