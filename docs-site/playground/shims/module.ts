// `node:module` for the Playground bundle. Collection reads its own
// package.json for the version that enters the configuration hash; the
// bundle answers it with the version injected when it was built.
declare const __CUDOC_VERSION__: string

export function createRequire(_from: string | URL) {
  return (id: string): unknown => {
    if (id === "../../package.json") return { version: __CUDOC_VERSION__ }
    throw new Error(`The Playground cannot require ${id}`)
  }
}

export default { createRequire }
