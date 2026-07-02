export interface SalesforceConfig {
  username: string;
  password: string;
  securityToken: string;
  apiVersion: string;
  loginUrl: string;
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
  const loginHost = sandbox ? "test.salesforce.com" : "login.salesforce.com";

  return {
    username,
    password,
    securityToken,
    apiVersion,
    loginUrl: process.env.SF_LOGIN_URL ?? `https://${loginHost}/services/Soap/u/${apiVersion}`,
  };
}
