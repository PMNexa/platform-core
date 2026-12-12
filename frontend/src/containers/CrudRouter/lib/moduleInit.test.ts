import { expect, test, vi } from "vitest";

// request -> requestError -> crudLabels -> request was a cycle; loading `request`
// first read UNAVAILABLE_MESSAGE before it was initialised (TDZ) and blanked the login page.
// The texts now live in the CRUD catalog (messages.ts), which imports nothing back.
test("request.ts loads first without a TDZ error", async () => {
  vi.resetModules();
  const request = await import("./request");
  const messages = (await import("../messages")).default;
  expect(messages.en.unavailable).toBe(request.UNAVAILABLE_MESSAGE);
});
