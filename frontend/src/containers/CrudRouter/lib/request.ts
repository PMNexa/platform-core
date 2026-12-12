import axios from "axios";
import type { BaseApiRequest } from "./baseApi";
import { RequestError } from "./requestError";

/**
 * `RequestError.message` when the API is still unavailable after the retries, instead of axios' "Request failed with
 * status code 503" - English, like every thrown message; screens show `errorMessage(error)`, which says it in the UI
 * language (the catalog's `unavailable`).
 */
export const UNAVAILABLE_MESSAGE = "The server is restarting (a new version is being deployed). Please try again in a minute.";

/**
 * Waits between attempts when the API is briefly unavailable (~32 s in all).
 * A deploy restarts the backend with nothing serving in between (the
 * `Recreate` strategy - one ReadWriteOnce volume), so for ~10-20 s the
 * ingress answers 503. Without a retry, saving a form in that window shows
 * "Request failed with status code 503".
 */
export const RETRY_DELAYS_MS = [1000, 2000, 3000, 5000, 8000, 13000];

/**
 * Whether a failed call is worth sending again. 503 = no backend was ready
 * to take the request, so it never ran: safe for any method. 502 / 504 may
 * come after the backend started on it: only a read is sent again.
 */
export function isRetriable(status: number | undefined, method: string): boolean {
  if (status === 503) return true;
  return (status === 502 || status === 504) && method.toUpperCase() === "GET";
}

/** `send`, sent again after each of `delays` while it fails with a retriable status (`isRetriable`). */
export async function withRetry<R>(
  send: () => Promise<R>,
  method: string,
  delays: readonly number[] = RETRY_DELAYS_MS,
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
): Promise<R> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await send();
    } catch (thrown) {
      const status = axios.isAxiosError(thrown) ? thrown.response?.status : undefined;
      if (attempt >= delays.length || !isRetriable(status, method)) throw thrown;
      await sleep(delays[attempt]);
    }
  }
}

/**
 * A `BaseApiRequest` (see `baseApi.ts`) backed by axios. The name stays
 * transport-neutral on purpose, so a caller never has to know which HTTP
 * client built the one it got. Same calling convention every
 * `createXBaseApi` factory uses (`init.method`, `init.body` as an
 * already-`JSON.stringify`'d string).
 */
export function createRequest(accessToken: string, baseURL = "", retryDelays: readonly number[] = RETRY_DELAYS_MS): BaseApiRequest {
  const client = axios.create({
    baseURL,
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
  });

  return async function request<R>(path: string, init?: RequestInit): Promise<R> {
    try {
      const headers = { ...(init?.headers as Record<string, string> | undefined) };
      // A multipart body: the browser sets Content-Type with its boundary;
      // the instance's JSON default would break it.
      const multipart = typeof FormData !== "undefined" && init?.body instanceof FormData;
      // `Accept: application/octet-stream` asks for the raw body (a file
      // download - `BaseApi.file`), not parsed JSON.
      const binary = headers.Accept === "application/octet-stream";
      const method = init?.method ?? "GET";
      const response = await withRetry(
        () =>
          client.request<R>({
            url: path,
            method,
            data: init?.body,
            headers: multipart ? { ...headers, "Content-Type": false as unknown as string } : headers,
            ...(binary ? { responseType: "blob" as const } : {}),
          }),
        method,
        retryDelays,
      );
      return response.data;
    } catch (thrown) {
      if (axios.isAxiosError(thrown)) {
        const body = thrown.response?.data as { message?: string; field_errors?: Record<string, string[]> | null } | undefined;
        const status = thrown.response?.status;
        const unavailable = !body?.message && (status === 502 || status === 503 || status === 504);
        throw new RequestError(body?.message ?? (unavailable ? UNAVAILABLE_MESSAGE : thrown.message), body?.field_errors ?? null, unavailable);
      }
      throw thrown;
    }
  };
}
