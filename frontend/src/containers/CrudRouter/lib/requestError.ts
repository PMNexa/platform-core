import { translator, type Locale } from "../../../i18n";
import messages from "../messages";
import type { CrudField } from "./types";

/** A failed API call: the server's `message`, plus its per-field reasons (`field_errors`, `"__root__"` = not about one field). */
export class RequestError extends Error {
  readonly fieldErrors: Record<string, string[]> | null;
  /** The API was unavailable (502/503/504) and sent no message of its own: `message` is only an English fallback - show `errorMessage(error)` (in the UI language). */
  readonly unavailable: boolean;

  constructor(message: string, fieldErrors: Record<string, string[]> | null = null, unavailable = false) {
    super(message);
    this.unavailable = unavailable;
    this.name = "RequestError";
    this.fieldErrors = fieldErrors && Object.keys(fieldErrors).length > 0 ? fieldErrors : null;
  }
}

/** `error`'s per-field reasons, for `CrudFormFields`'s `errors`. */
export function fieldErrorsOf(error: Error | null | undefined): Record<string, string[]> | undefined {
  return error instanceof RequestError ? (error.fieldErrors ?? undefined) : undefined;
}

/** An error as text for the user: "the server is restarting" in the UI language (`locale`, default the current one) for an unavailable API, else the error's own message. */
export function errorMessage(error: unknown, locale?: Locale): string {
  if (error instanceof RequestError && error.unavailable) return translator(messages, locale)("unavailable");
  return error instanceof Error ? error.message : String(error);
}

/**
 * A form's error line: each reason, named by its field's label ("Check-ins
 * are for: Can't be longer than ...") - not just "Request failed
 * validation." - including fields the form doesn't show.
 */
export function formErrorMessage<T>(error: Error, fields: CrudField<T>[], locale?: Locale): string {
  const reasons = fieldErrorsOf(error);
  if (!reasons) return errorMessage(error, locale);
  return Object.entries(reasons)
    .map(([key, messages]) => {
      const label = key === "__root__" || key === "non_field_errors" ? "" : (fields.find((f) => f.key === key)?.label ?? key.replace(/_/g, " "));
      return `${label ? `${label}: ` : ""}${messages.join(" ")}`;
    })
    .join(" ");
}
