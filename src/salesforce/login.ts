import type { SalesforceConfig } from "../config.js";
import { debug } from "../logger.js";

export interface SalesforceSession {
  sessionId: string;
  instanceUrl: string;
  userId: string;
  sessionSecondsValid: number;
  obtainedAt: number;
}

export async function soapLogin(config: SalesforceConfig): Promise<SalesforceSession> {
  const body = `<?xml version="1.0" encoding="utf-8" ?>
<env:Envelope xmlns:env="http://schemas.xmlsoap.org/soap/envelope/">
  <env:Body>
    <n1:login xmlns:n1="urn:partner.soap.sforce.com">
      <n1:username>${escapeXml(config.username)}</n1:username>
      <n1:password>${escapeXml(config.password + config.securityToken)}</n1:password>
    </n1:login>
  </env:Body>
</env:Envelope>`;

  debug("SOAP login", { username: config.username, loginUrl: config.loginUrl });

  const res = await fetch(config.loginUrl, {
    method: "POST",
    headers: {
      "Content-Type": "text/xml; charset=UTF-8",
      SOAPAction: "login",
    },
    body,
  });

  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Salesforce login failed (${res.status}): ${extractSoapFault(text)}`);
  }

  const sessionId = extractTag(text, "sessionId");
  const serverUrl = extractTag(text, "serverUrl");
  const userId = extractTag(text, "userId");
  const sessionSecondsValid = Number(extractTag(text, "sessionSecondsValid") || "43200");

  if (!sessionId || !serverUrl || !userId) {
    throw new Error("Salesforce login response missing sessionId, serverUrl, or userId");
  }

  const instanceUrl = new URL(serverUrl).origin;

  return {
    sessionId,
    instanceUrl,
    userId,
    sessionSecondsValid,
    obtainedAt: Date.now(),
  };
}

function escapeXml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function extractTag(xml: string, tag: string): string | undefined {
  const re = new RegExp(`<(?:[\\w-]+:)?${tag}>([^<]*)</(?:[\\w-]+:)?${tag}>`);
  return re.exec(xml)?.[1];
}

function extractSoapFault(xml: string): string {
  return extractTag(xml, "faultstring") ?? xml.slice(0, 200);
}
