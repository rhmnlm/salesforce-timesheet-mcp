import { describe, expect, it } from "vitest";
import {
  assertSalesforceId,
  soqlDateLiteral,
  soqlIdLiteral,
  soqlStringLiteral,
} from "../src/salesforce/soql.js";

describe("soqlStringLiteral", () => {
  it("wraps values in single quotes", () => {
    expect(soqlStringLiteral("hello")).toBe("'hello'");
  });

  it("escapes single quotes and backslashes", () => {
    expect(soqlStringLiteral("a'b\\c")).toBe("'a\\'b\\\\c'");
  });
});

describe("soqlIdLiteral", () => {
  it("accepts 15-character Salesforce Ids", () => {
    expect(soqlIdLiteral("001000000000000")).toBe("'001000000000000'");
  });

  it("rejects injection payloads", () => {
    expect(() => soqlIdLiteral("001' OR Id != '")).toThrow(/Invalid Salesforce/);
  });
});

describe("soqlDateLiteral", () => {
  it("returns unquoted ISO dates for SOQL date literals", () => {
    expect(soqlDateLiteral("2026-07-04")).toBe("2026-07-04");
  });

  it("rejects malformed dates", () => {
    expect(() => soqlDateLiteral("2026-7-4")).toThrow(/Invalid date/);
  });
});

describe("assertSalesforceId", () => {
  it("accepts 18-character Ids", () => {
    expect(() => assertSalesforceId("001000000000000AAA")).not.toThrow();
  });

  it("rejects short strings", () => {
    expect(() => assertSalesforceId("short")).toThrow(/Invalid Salesforce/);
  });
});
