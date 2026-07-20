import { z } from "zod";
import { SF_ID_RE } from "../salesforce/soql.js";

export const salesforceIdSchema = z
  .string()
  .regex(SF_ID_RE, "Invalid Salesforce Id");

const MAX_HOURS_PER_DAY = 24;

const dayHoursSchema = z
  .object({
    sunday: z.number().min(0).max(MAX_HOURS_PER_DAY).optional(),
    monday: z.number().min(0).max(MAX_HOURS_PER_DAY).optional(),
    tuesday: z.number().min(0).max(MAX_HOURS_PER_DAY).optional(),
    wednesday: z.number().min(0).max(MAX_HOURS_PER_DAY).optional(),
    thursday: z.number().min(0).max(MAX_HOURS_PER_DAY).optional(),
    friday: z.number().min(0).max(MAX_HOURS_PER_DAY).optional(),
    saturday: z.number().min(0).max(MAX_HOURS_PER_DAY).optional(),
  })
  .strict();

const dayNotesSchema = z
  .object({
    monday: z.string().max(1000).optional(),
    tuesday: z.string().max(1000).optional(),
    wednesday: z.string().max(1000).optional(),
    thursday: z.string().max(1000).optional(),
    friday: z.string().max(1000).optional(),
  })
  .strict();

export const listTasksSchema = z.object({
  assignmentId: salesforceIdSchema.describe("pse__Assignment__c Id"),
});

export const getTimecardSchema = z.object({
  weekEnding: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .describe("Week ending Saturday date (YYYY-MM-DD)"),
});

const taskEntrySchema = z.object({
  projectTaskId: salesforceIdSchema.describe("pse__Project_Task__c Id"),
  projectTaskAssignmentId: salesforceIdSchema
    .optional()
    .describe("pse__Project_Task_Assignment__c Id"),
  taskTimeId: salesforceIdSchema
    .optional()
    .describe("Existing pse__Task_Time__c Id when updating"),
  hoursByDay: dayHoursSchema.describe("Hours on the task row per day"),
});

export const saveTimecardSchema = z
  .object({
    weekEnding: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .describe("Week ending Saturday date (YYYY-MM-DD)"),
    assignmentId: salesforceIdSchema
      .optional()
      .describe("Required when creating; omit when updating with headerId"),
    projectId: salesforceIdSchema
      .optional()
      .describe("Required when creating; omit when updating with headerId"),
    headerId: salesforceIdSchema
      .optional()
      .describe("Existing header Id to update; omit to create"),
    notesByDay: dayNotesSchema
      .optional()
      .describe("Notes on the main/header row only (Mon–Fri)"),
    tasks: z
      .array(taskEntrySchema)
      .min(1)
      .describe("One or more project tasks with hours"),
  })
  .refine((data) => data.headerId || (data.assignmentId && data.projectId), {
    message: "assignmentId and projectId are required when creating a new timecard (no headerId)",
  });

export const syncHeaderHoursSchema = z.object({
  headerId: salesforceIdSchema,
});

export const submitTimecardSchema = z.object({
  headerId: salesforceIdSchema,
  confirmed: z
    .literal(true)
    .describe(
      "Must be true only after the user has reviewed a full summary and explicitly approved submission",
    ),
});

export const deleteTimecardSchema = z.object({
  headerId: salesforceIdSchema,
  confirmed: z
    .literal(true)
    .describe(
      "Must be true only after the user has explicitly approved deleting this Saved timecard",
    ),
});

export const headerIdSchema = z.object({
  headerId: salesforceIdSchema,
});

export function zodToJsonSchema(schema: z.ZodTypeAny): Record<string, unknown> {
  // MCP SDK accepts raw JSON schema objects; Zod 3 doesn't ship zodToJsonSchema.
  // We inline minimal schemas per tool in server.ts instead.
  return {};
}
