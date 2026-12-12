import axios, { AxiosError, AxiosHeaders } from "axios";
import { describe, expect, it } from "vitest";
import { createRequest, isRetriable, UNAVAILABLE_MESSAGE, withRetry } from "./request";
import { RequestError } from "./requestError";

function httpError(status: number, data: unknown = "<html>503 Service Temporarily Unavailable</html>"): AxiosError {
  const config = { headers: new AxiosHeaders() };
  return new AxiosError(`Request failed with status code ${status}`, "ERR_BAD_RESPONSE", config, null, {
    status, statusText: "", headers: {}, config, data,
  });
}

/** `send` failing with each of `statuses`, then answering "ok". */
function flaky(...statuses: number[]) {
  let calls = 0;
  const send = async () => {
    const status = statuses[calls++];
    if (status) throw httpError(status);
    return "ok";
  };
  return { send, calls: () => calls };
}

const noSleep = async () => {};

describe("isRetriable", () => {
  it("retries 503 for any method (the backend never saw the request)", () => {
    expect(isRetriable(503, "GET")).toBe(true);
    expect(isRetriable(503, "PATCH")).toBe(true);
    expect(isRetriable(503, "POST")).toBe(true);
  });

  it("retries 502 / 504 only for reads", () => {
    expect(isRetriable(502, "get")).toBe(true);
    expect(isRetriable(504, "GET")).toBe(true);
    expect(isRetriable(502, "PATCH")).toBe(false);
    expect(isRetriable(504, "POST")).toBe(false);
  });

  it("never retries other answers", () => {
    for (const status of [undefined, 400, 401, 403, 404, 500]) expect(isRetriable(status, "GET")).toBe(false);
  });
});

describe("withRetry", () => {
  it("sends again while the backend restarts (PATCH feed during a deploy)", async () => {
    const waits: number[] = [];
    const f = flaky(503, 503);
    await expect(withRetry(f.send, "PATCH", [10, 20, 30], async (ms) => void waits.push(ms))).resolves.toBe("ok");
    expect(f.calls()).toBe(3);
    expect(waits).toEqual([10, 20]);
  });

  it("gives up after the last delay", async () => {
    const f = flaky(503, 503, 503);
    await expect(withRetry(f.send, "GET", [1, 1], noSleep)).rejects.toThrow("503");
    expect(f.calls()).toBe(3);
  });

  it("does not resend a write after a 502 / a 400", async () => {
    const a = flaky(502);
    await expect(withRetry(a.send, "PATCH", [1], noSleep)).rejects.toThrow("502");
    expect(a.calls()).toBe(1);
    const b = flaky(400);
    await expect(withRetry(b.send, "GET", [1], noSleep)).rejects.toThrow("400");
    expect(b.calls()).toBe(1);
  });
});

describe("createRequest", () => {
  it("turns a 503 the ingress answers (HTML, no message) into a readable error, after retrying", async () => {
    // Every call answers 503, as the ingress does while the backend restarts.
    let calls = 0;
    const saved = axios.defaults.adapter;
    axios.defaults.adapter = async () => {
      calls++;
      throw httpError(503);
    };
    try {
      const request = createRequest("t", "", [0, 0]);
      const error = await request("/api/v1/feeds/G02", { method: "PATCH", body: "{}" }).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(RequestError);
      expect((error as Error).message).toBe(UNAVAILABLE_MESSAGE);
      expect((error as RequestError).unavailable).toBe(true);
      expect(calls).toBe(3);
    } finally {
      axios.defaults.adapter = saved;
    }
  });
});
