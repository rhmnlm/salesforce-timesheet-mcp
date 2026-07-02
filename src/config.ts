export interface SalesforceConfig {
  username: string;
  password: string;
  securityToken: string;
  apiVersion: string;
  loginUrl: string;
}

const ALLOWED_LOGIN_HOSTS = new Set(["login.salesforce.com", "test.salesforce.com"]);

function resolveLoginUrl(sandbox: boolean, apiVersion: string): string {
  const override = process.env.SF_LOGIN_URL;
  if (override) {
    return validateLoginUrl(override);
  }
  const loginHost = sandbox ? "test.salesforce.com" : "login.salesforce.com";
  return `https://${loginHost}/services/Soap/u/${apiVersion}`;
}

function validateLoginUrl(url: string): string {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error("SF_LOGIN_URL must be a valid HTTPS URL");
  }
  if (parsed.protocol !== "https:") {
    throw new Error("SF_LOGIN_URL must use https");
  }
  if (!ALLOWED_LOGIN_HOSTS.has(parsed.hostname)) {
    throw new Error(
      `SF_LOGIN_URL host must be one of: ${[...ALLOWED_LOGIN_HOSTS].join(", ")}`,
    );
  }
  return url;
}

export function loadConfig(): SalesforceConfig {
  const username = process.env.SF_USERNAME;
  const password = process.env.SF_PASSWORD;
  const securityToken = process.env.SF_SECURITY_TOKEN;

  if (!username || !password || !securityToken) {
    throw new Error(
      "Missing Salesforce credentials. Set SF_USERNAME, SF_PASSWORD, and SF_SECURITY_TOKEN environment variables.",
    );
  }

  const sandbox = process.env.SF_SANDBOX === "1" || process.env.SF_SANDBOX === "true";
  const apiVersion = process.env.SF_API_VERSION ?? "60.0";

  return {
    username,
    password,
    securityToken,
    apiVersion,
    loginUrl: resolveLoginUrl(sandbox, apiVersion),
  };
}
