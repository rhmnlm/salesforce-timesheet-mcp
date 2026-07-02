import { describe, expect, it } from "vitest";
import { ZodError } from "zod";
import { AccessDeniedError } from "../src/salesforce/authorization.js";
import { TimecardBlockedError } from "../src/salesforce/timecard.js";
import { clientErrorMessage } from "../src/errors.js";

describe("clientErrorMessage", () => {
  it("hides raw Salesforce API errors", () => {
    const msg = clientErrorMessage(new Error("Salesforce API 403: insufficient access rights on cross-reference id"));
    expect(msg).toBe("An error occurred while calling Salesforce. Enable SF_DEBUG=1 for details.");
  });

  it("returns validation errors as generic input message", () => {
    expect(clientErrorMessage(new ZodError([]))).toBe("Invalid tool input");
  });

  it("returns access denied messages", () => {
    expect(clientErrorMessage(new AccessDeniedError("Timecard not found or not accessible"))).toBe(
      "Timecard not found or not accessible",
    );
  });

  it("returns timecard blocked messages", () => {
    expect(
      clientErrorMessage(new TimecardBlockedError("locked", { blocked: true })),
    ).toBe("locked");
  });

  it("returns safe validation messages", () => {
    expect(clientErrorMessage(new Error("Invalid Salesforce assignmentId"))).toBe(
      "Invalid Salesforce assignmentId",
    );
  });
});
