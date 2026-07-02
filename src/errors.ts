import { ZodError } from "zod";
import { AccessDeniedError } from "./salesforce/authorization.js";
import { TimecardBlockedError } from "./salesforce/timecard.js";

const SAFE_ERROR_PREFIXES = [
  "Invalid Salesforce",
  "Invalid date",
  "Invalid tool input",
  "Missing ",
  "must be a ",
  "Timecard not found",
  "Assignment not found",
  "Task time row not found",
  "projectId does not match",
  "Project task not found",
  "Timecard is already",
  "Cannot create timecard",
  "weekEnding must be",
  "assignmentId and projectId",
  "SF_LOGIN_URL",
];

/** User-facing error text; full details stay in stderr via logError. */
export function clientErrorMessage(err: unknown): string {
  if (err instanceof ZodError) {
    return "Invalid tool input";
  }
  if (err instanceof TimecardBlockedError || err instanceof AccessDeniedError) {
    return err.message;
  }
  if (err instanceof Error) {
    if (SAFE_ERROR_PREFIXES.some((p) => err.message.startsWith(p) || err.message.includes(p))) {
      return err.message;
    }
  }
  return "An error occurred while calling Salesforce. Enable SF_DEBUG=1 for details.";
}
