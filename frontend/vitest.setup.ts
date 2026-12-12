import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";

// Tables remember their state in localStorage (`persistKey`); start every
// test with nothing remembered.
// `window.localStorage` is jsdom's; the `typeof` guard keeps a missing or
// stubbed Storage (Node's own, see vitest.config.ts) from failing every test.
afterEach(() => {
  const storage = (globalThis as { window?: { localStorage?: Storage } })
    .window?.localStorage;
  if (typeof storage?.clear === "function") storage.clear();
});
