// metro.config.js
// Expo SDK 54 + React Three Fiber / Three.js asset support

const { createHash } = require("node:crypto");
const { getDefaultConfig } = require("expo/metro-config");
const { installLegacyMetroWatcherEvents } = require("./compat/metro-watcher-events.cjs");

const config = getDefaultConfig(__dirname);

// Keep Expo SDK 54's dev-server observers compatible with patched Metro's
// aggregated watcher events. Bundle/export behavior and existing middleware
// stay unchanged.
const enhanceMiddleware = config.server.enhanceMiddleware;
config.server.enhanceMiddleware = (middleware, server) => {
  installLegacyMetroWatcherEvents(server);
  return enhanceMiddleware ? enhanceMiddleware(middleware, server) : middleware;
};

// Expo inlines its public environment in web and native transforms. A cached
// transform from a different build can otherwise retain its backend or flags.
const publicEnvironment = Object.keys(process.env)
  .filter(key => key.startsWith("EXPO_PUBLIC_"))
  .sort()
  .map(key => [key, process.env[key]]);
const publicConfigHash = createHash("sha256")
  .update(JSON.stringify(publicEnvironment))
  .digest("hex");
config.cacheVersion = config.cacheVersion + ":" + publicConfigHash;

/**
 * Treat 3D model files as static assets instead of source code.
 *
 * - .glb  = self-contained binary glTF model
 * - .gltf = JSON glTF model
 * - .bin  = external geometry buffer sometimes referenced by .gltf
 */
const additionalAssetExtensions = [
  "glb",
  "gltf",
  "bin",
];

for (const extension of additionalAssetExtensions) {
  if (!config.resolver.assetExts.includes(extension)) {
    config.resolver.assetExts.push(extension);
  }
}

// whatwg-url-without-unicode is CommonJS and reads punycode.ucs2. Metro's
// default module-field preference chooses punycode.es6.js, whose namespace
// exports ucs2decode/ucs2encode but only puts ucs2 on its default export.
// Resolve this CJS dependency to its CJS entry on both web and native.
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const target = moduleName === "punycode" ? "punycode/punycode.js" : moduleName;
  return context.resolveRequest(context, target, platform);
};

module.exports = config;
