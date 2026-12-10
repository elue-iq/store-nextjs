// The app shares the website's product data and rules (../lib: products, prices, calories,
// delivery rules, the logo), so a change there is one change for both.
const { getDefaultConfig } = require("expo/metro-config");
const path = require("path");

const projectRoot = __dirname;
const sharedLib = path.resolve(projectRoot, "..", "lib");

const config = getDefaultConfig(projectRoot);
config.watchFolders = [sharedLib];
// Shared files resolve packages from the app's own node_modules only (not the website's).
config.resolver.nodeModulesPaths = [path.resolve(projectRoot, "node_modules")];

module.exports = config;
