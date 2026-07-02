import { getRecord, getUserId, soql } from "./client.js";
import { assignmentOpenStatusSoql } from "./assignments.js";
import { getResourceContactId } from "./resource.js";
import { soqlIdLiteral } from "./soql.js";

export class AccessDeniedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AccessDeniedError";
  }
}

export async function assertHeaderOwnedByUser(headerId: string): Promise<void> {
  const userId = await getUserId();
  const header = await getRecord<{ OwnerId: string }>("pse__Timecard_Header__c", headerId, [
    "OwnerId",
  ]);
  if (header.OwnerId !== userId) {
    throw new AccessDeniedError("Timecard not found or not accessible");
  }
}

export async function assertAssignmentAccessible(assignmentId: string): Promise<void> {
  const resourceId = await getResourceContactId();
  const statusFilter = assignmentOpenStatusSoql();
  const result = await soql<{ Id: string }>(
    `SELECT Id FROM pse__Assignment__c WHERE Id=${soqlIdLiteral(assignmentId, "assignmentId")} AND pse__Resource__c=${soqlIdLiteral(resourceId, "resourceId")} AND ${statusFilter} LIMIT 1`,
  );
  if (!result.records.length) {
    throw new AccessDeniedError("Assignment not found or not accessible");
  }
}

export async function assertAssignmentProject(
  assignmentId: string,
  projectId: string,
): Promise<void> {
  const result = await soql<{ pse__Project__c: string }>(
    `SELECT pse__Project__c FROM pse__Assignment__c WHERE Id=${soqlIdLiteral(assignmentId, "assignmentId")} LIMIT 1`,
  );
  const assignment = result.records[0];
  if (!assignment || assignment.pse__Project__c !== projectId) {
    throw new AccessDeniedError("projectId does not match assignment");
  }
}

export async function assertProjectTaskOnAssignment(
  projectTaskId: string,
  assignmentId: string,
): Promise<void> {
  const result = await soql<{ Id: string }>(
    `SELECT Id FROM pse__Project_Task_Assignment__c WHERE pse__Project_Task__c=${soqlIdLiteral(projectTaskId, "projectTaskId")} AND pse__Assignment__c=${soqlIdLiteral(assignmentId, "assignmentId")} LIMIT 1`,
  );
  if (!result.records.length) {
    throw new AccessDeniedError("Project task not found or not on this assignment");
  }
}

export async function assertTaskTimeOnHeader(
  taskTimeId: string,
  headerId: string,
): Promise<void> {
  const result = await soql<{ pse__Timecard__c: string }>(
    `SELECT pse__Timecard__c FROM pse__Task_Time__c WHERE Id=${soqlIdLiteral(taskTimeId, "taskTimeId")} LIMIT 1`,
  );
  const row = result.records[0];
  if (!row || row.pse__Timecard__c !== headerId) {
    throw new AccessDeniedError("Task time row not found or does not belong to this timecard");
  }
}
