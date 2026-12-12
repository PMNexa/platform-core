import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
import { noNodeWebStorageExecArgv } from "./vitest.webstorage.ts";

// Separate from vite.config.ts on purpose - that one configures the
// Module Federation host app (federation plugin, chrome89 build target),
// neither of which the component tests below need or want.
export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./vitest.setup.ts"],
    // Node 25's own Web Storage off in the workers (see the file).
    execArgv: noNodeWebStorageExecArgv,
  },
});
