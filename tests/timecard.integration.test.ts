import { describe, expect, it } from "vitest";

const hasCreds =
  !!process.env.SF_USERNAME &&
  !!process.env.SF_PASSWORD &&
  !!process.env.SF_SECURITY_TOKEN;

describe.skipIf(!hasCreds)("integration: Salesforce PSA", () => {
  it("lists assignments", async () => {
    const { listAssignments } = await import("../src/salesforce/timecard.js");
    const result = await listAssignments();
    expect(Array.isArray(result.assignments)).toBe(true);
    expect(result.diagnostics.openAssignmentCount).toBeGreaterThanOrEqual(0);
  });
});
