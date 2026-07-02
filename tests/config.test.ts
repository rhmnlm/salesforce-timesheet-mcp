import { afterEach, describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.js";

const ENV_KEYS = ["SF_USERNAME", "SF_PASSWORD", "SF_SECURITY_TOKEN", "SF_LOGIN_URL", "SF_SANDBOX"] as const;

function setBaseEnv(): void {
  process.env.SF_USERNAME = "user@example.com";
  process.env.SF_PASSWORD = "password";
  process.env.SF_SECURITY_TOKEN = "token";
  delete process.env.SF_LOGIN_URL;
  delete process.env.SF_SANDBOX;
}

describe("loadConfig login URL", () => {
  afterEach(() => {
    for (const key of ENV_KEYS) {
      delete process.env[key];
    }
  });

  it("defaults to production login host", () => {
    setBaseEnv();
    const config = loadConfig();
    expect(config.loginUrl).toBe("https://login.salesforce.com/services/Soap/u/60.0");
  });

  it("allows sandbox override host", () => {
    setBaseEnv();
    process.env.SF_SANDBOX = "1";
    const config = loadConfig();
    expect(config.loginUrl).toBe("https://test.salesforce.com/services/Soap/u/60.0");
  });

  it("accepts allowed SF_LOGIN_URL override", () => {
    setBaseEnv();
    process.env.SF_LOGIN_URL = "https://test.salesforce.com/services/Soap/u/60.0";
    const config = loadConfig();
    expect(config.loginUrl).toBe("https://test.salesforce.com/services/Soap/u/60.0");
  });

  it("rejects arbitrary SF_LOGIN_URL hosts", () => {
    setBaseEnv();
    process.env.SF_LOGIN_URL = "https://evil.example.com/services/Soap/u/60.0";
    expect(() => loadConfig()).toThrow(/SF_LOGIN_URL host must be one of/);
  });

  it("rejects non-https SF_LOGIN_URL", () => {
    setBaseEnv();
    process.env.SF_LOGIN_URL = "http://login.salesforce.com/services/Soap/u/60.0";
    expect(() => loadConfig()).toThrow(/SF_LOGIN_URL must use https/);
  });
});
