// Node 25 turned Web Storage on by default: without `--localstorage-file`
// its global `localStorage` is a stub with no `clear()` and no real storage,
// and it shadows the jsdom one. Tests then either fail outright
// (`clear is not a function`) or silently forget everything that
// `persistKey` tables write - `readPersisted`/`writePersisted` swallow the
// error. Turn Node's own storage off in the test workers so jsdom's
// applies. Only passed when this Node knows the flag - older ones reject
// unknown flags outright.
//
// Shared by every module frontend's vitest.config.ts that renders
// platform-core tables (platform-core itself, warehouse):
//   test: { execArgv: noNodeWebStorageExecArgv }
// (vitest 4 dropped `poolOptions.{forks,threads}.execArgv` for a top-level
// `test.execArgv` that applies to whichever pool runs.)
export const NO_NODE_WEBSTORAGE = "--no-experimental-webstorage";

export const noNodeWebStorageExecArgv = process.allowedNodeEnvironmentFlags.has(
  NO_NODE_WEBSTORAGE,
)
  ? [NO_NODE_WEBSTORAGE]
  : [];
