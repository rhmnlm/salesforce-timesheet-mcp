import { describe, expect, it } from "vitest";
import { buildHeaderHourPatch, totalFromHeaderPatch } from "../src/sync-header-hours.js";
import { assertWeekEndingSaturday, suggestPreviousSaturday, weekRangeFromEnding } from "../src/week.js";

describe("weekRangeFromEnding", () => {
  it("computes Sunday start from Saturday end", () => {
    expect(weekRangeFromEnding("2026-07-04")).toEqual({
      startDate: "2026-06-28",
      endDate: "2026-07-04",
    });
  });

  it("rejects non-Saturday week ending", () => {
    expect(() => weekRangeFromEnding("2026-07-05")).toThrow(/Saturday/);
  });

  it("suggests previous Saturday for a Sunday date", () => {
    expect(suggestPreviousSaturday("2026-06-28")).toBe("2026-06-27");
  });
});

describe("buildHeaderHourPatch", () => {
  it("sums hours across multiple tasks per day", () => {
    const patch = buildHeaderHourPatch([
      { pse__Monday_Hours__c: 4, pse__Tuesday_Hours__c: 0 },
      { pse__Monday_Hours__c: 4, pse__Tuesday_Hours__c: 8 },
    ]);
    expect(patch.pse__Monday_Hours__c).toBe(8);
    expect(patch.pse__Tuesday_Hours__c).toBe(8);
    expect(totalFromHeaderPatch(patch)).toBe(16);
  });

  it("handles user redistribution example (4+4 then 4+2+2)", () => {
    const initial = buildHeaderHourPatch([
      { pse__Monday_Hours__c: 4 },
      { pse__Monday_Hours__c: 4 },
    ]);
    expect(initial.pse__Monday_Hours__c).toBe(8);

    const updated = buildHeaderHourPatch([
      { pse__Monday_Hours__c: 4 },
      { pse__Monday_Hours__c: 2 },
      { pse__Monday_Hours__c: 2 },
    ]);
    expect(updated.pse__Monday_Hours__c).toBe(8);
  });
});

describe("assertWeekEndingSaturday", () => {
  it("accepts Saturday", () => {
    expect(() => assertWeekEndingSaturday("2026-07-04")).not.toThrow();
  });
});
