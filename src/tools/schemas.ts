import { z } from "zod";

const dayHoursSchema = z
  .object({
    sunday: z.number().min(0).optional(),
    monday: z.number().min(0).optional(),
    tuesday: z.number().min(0).optional(),
    wednesday: z.number().min(0).optional(),
    thursday: z.number().min(0).optional(),
    friday: z.number().min(0).optional(),
    saturday: z.number().min(0).optional(),
  })
  .strict();

const dayNotesSchema = z
  .object({
    monday: z.string().optional(),
    tuesday: z.string().optional(),
    wednesday: z.string().optional(),
    thursday: z.string().optional(),
    friday: z.string().optional(),
  })
  .strict();

export const listTasksSchema = z.object({
  assignmentId: z.string().min(15).describe("pse__Assignment__c Id"),
});

export const getTimecardSchema = z.object({
  weekEnding: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .describe("Week ending Saturday date (YYYY-MM-DD)"),
});

const taskEntrySchema = z.object({
  projectTaskId: z.string().min(15).describe("pse__Project_Task__c Id"),
  projectTaskAssignmentId: z
    .string()
    .min(15)
    .optional()
    .describe("pse__Project_Task_Assignment__c Id"),
  taskTimeId: z
    .string()
    .min(15)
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
    assignmentId: z
      .string()
      .min(15)
      .optional()
      .describe("Required when creating; omit when updating with headerId"),
    projectId: z
      .string()
      .min(15)
      .optional()
      .describe("Required when creating; omit when updating with headerId"),
    headerId: z
      .string()
      .min(15)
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
  headerId: z.string().min(15),
});

export const submitTimecardSchema = z.object({
  headerId: z.string().min(15),
  confirmed: z
    .literal(true)
    .describe(
      "Must be true only after the user has reviewed a full summary and explicitly approved submission",
    ),
});

export function zodToJsonSchema(schema: z.ZodTypeAny): Record<string, unknown> {
  // MCP SDK accepts raw JSON schema objects; Zod 3 doesn't ship zodToJsonSchema.
  // We inline minimal schemas per tool in server.ts instead.
  return {};
}
