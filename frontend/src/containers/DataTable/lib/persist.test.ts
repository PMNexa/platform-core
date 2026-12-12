import { describe, expect, it } from "vitest";
import { readPersisted, writePersisted } from "./persist";

// Node 25 turned its own Web Storage on by default. Its global
// `localStorage` (no `--localstorage-file`) has no `clear()` and shadowed
// jsdom's, so the `afterEach` in vitest.setup.ts threw and all 239 tests
// failed. These pin the fix: Node's storage off in the workers
// (vitest.config.ts), jsdom's storage in use and wiped between tests.
const NO_NODE_WEBSTORAGE = "--no-experimental-webstorage";

describe("test storage", () => {
  it("runs workers without Node's built-in Web Storage when this Node has it", () => {
    if (!process.allowedNodeEnvironmentFlags.has(NO_NODE_WEBSTORAGE)) return;
    expect(process.execArgv).toContain(NO_NODE_WEBSTORAGE);
  });

  it("gives tests jsdom's Storage, with a working clear()", () => {
    expect(globalThis.localStorage).toBe(window.localStorage);
    expect(window.localStorage).toBeInstanceOf(window.Storage);
    expect(typeof window.localStorage.clear).toBe("function");
  });

  it("remembers a table state within a test", () => {
    writePersisted("stav-1", { page: 3, search: "pp" });
    expect(readPersisted("stav-1")).toEqual({ page: 3, search: "pp" });
    expect(window.localStorage.getItem("platform-core:stav-1")).toBe('{"page":3,"search":"pp"}');
  });

  it("starts the next test with nothing remembered (vitest.setup.ts afterEach)", () => {
    expect(readPersisted("stav-1")).toBeNull();
    expect(window.localStorage.length).toBe(0);
  });
});
