import { getUserId, soql } from "./client.js";
import { soqlIdLiteral } from "./soql.js";

export async function getResourceContactId(): Promise<string> {
  const userId = await getUserId();
  const result = await soql<{ Id: string }>(
    `SELECT Id FROM Contact WHERE pse__Salesforce_User__c=${soqlIdLiteral(userId, "userId")} LIMIT 1`,
  );
  if (!result.records.length) {
    throw new Error(`No PSA resource Contact found for user ${userId}`);
  }
  return result.records[0].Id;
}
