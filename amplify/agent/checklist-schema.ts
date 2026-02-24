import { z } from "zod";

export const ChecklistItemSchema = z.object({
  id: z.number(),
  category: z.string(),
  question: z.string().nullable(),
  question_details: z.record(z.string(), z.string()).nullable().optional(),
  options: z.array(z.string()),
  note: z.string().nullable().optional(),
  note_sub: z.string().nullable().optional(),
  warning: z.string().nullable().optional(),
  example: z.string().nullable().optional(),
  requirements: z.record(z.string(), z.string()).nullable().optional(),
});

export const DocumentInfoSchema = z.object({
  title: z.string().nullable(),
  service_name: z.string().nullable(),
  target_area: z.string().nullable(),
  distributor: z.string().nullable(),
  vol: z.string().nullable(),
  year: z.string().nullable(),
  version_code: z.string().nullable(),
  document_date: z.string().nullable(),
});

export const UrlsSchema = z.object({
  terms_and_conditions: z.array(z.string()).optional(),
});

export const ContactInfoSchema = z.object({
  note: z.string().nullable(),
  qr_code_info: z.string().nullable(),
});

export const LegalConsentSchema = z.object({
  text: z.string().nullable(),
  checked: z.boolean().nullable(),
});

export const ChecklistDocumentSchema = z.object({
  document_info: DocumentInfoSchema,
  urls: UrlsSchema.optional(),
  checklist_items: z.array(ChecklistItemSchema),
  contact_info: ContactInfoSchema,
  legal_consent: LegalConsentSchema,
});

export type ChecklistDocument = z.infer<typeof ChecklistDocumentSchema>;
export type ChecklistItem = z.infer<typeof ChecklistItemSchema>;
