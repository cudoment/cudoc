// Injected into the bundle for the global `process`. It exports that name
// alone: esbuild replaces every free identifier an injected file exports.
export { process } from "./process.js"
