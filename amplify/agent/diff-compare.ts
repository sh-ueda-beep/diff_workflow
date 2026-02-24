import { tool } from "ai";
import { z } from "zod";
import { ChecklistDocumentSchema } from "./checklist-schema.js";
import type { ChecklistDocument, ChecklistItem } from "./checklist-schema.js";
import { mockChecklist } from "./mock-checklist.js";

const DiffTypeSchema = z.enum(["modified", "added", "removed", "unchanged"]);

const FieldDiffSchema = z.object({
  fieldPath: z.string(),
  type: DiffTypeSchema,
  expected: z.string().optional(),
  actual: z.string().optional(),
});

const DiffSummarySchema = z.object({
  total: z.number(),
  unchanged: z.number(),
  modified: z.number(),
  added: z.number(),
  removed: z.number(),
});

export type DiffType = z.infer<typeof DiffTypeSchema>;
export type FieldDiff = z.infer<typeof FieldDiffSchema>;
export type DiffSummary = z.infer<typeof DiffSummarySchema>;

// ai SDK の tool() 形式で差分比較ツールを定義
export const diffCompareTool = tool({
  description:
    "OCR抽出データとモックデータをフィールド単位で比較し、差分を検出する。",
  inputSchema: z.object({
    extracted: ChecklistDocumentSchema,
  }),
  outputSchema: z.object({
    summary: DiffSummarySchema,
    diffs: z.array(FieldDiffSchema),
  }),
  execute: async ({ extracted }: { extracted: ChecklistDocument }) => {
    const diffs: FieldDiff[] = [];

    compareDocumentInfo(mockChecklist, extracted, diffs);
    compareChecklistItems(mockChecklist, extracted, diffs);
    compareContactInfo(mockChecklist, extracted, diffs);
    compareLegalConsent(mockChecklist, extracted, diffs);

    const summary: DiffSummary = {
      total: diffs.length,
      unchanged: diffs.filter((d) => d.type === "unchanged").length,
      modified: diffs.filter((d) => d.type === "modified").length,
      added: diffs.filter((d) => d.type === "added").length,
      removed: diffs.filter((d) => d.type === "removed").length,
    };

    return { summary, diffs };
  },
});

function compareField(
  path: string,
  expected: unknown,
  actual: unknown,
  diffs: FieldDiff[]
): void {
  const expectedStr = JSON.stringify(expected);
  const actualStr = JSON.stringify(actual);

  if (expectedStr === actualStr) {
    diffs.push({ fieldPath: path, type: "unchanged", expected: expectedStr, actual: actualStr });
  } else {
    diffs.push({ fieldPath: path, type: "modified", expected: expectedStr, actual: actualStr });
  }
}

function compareDocumentInfo(
  mock: ChecklistDocument,
  extracted: ChecklistDocument,
  diffs: FieldDiff[]
): void {
  const fields = [
    "title",
    "service_name",
    "target_area",
    "distributor",
    "vol",
    "year",
    "version_code",
    "document_date",
  ] as const;

  for (const field of fields) {
    compareField(
      `document_info.${field}`,
      mock.document_info[field],
      extracted.document_info[field],
      diffs
    );
  }
}

function compareChecklistItems(
  mock: ChecklistDocument,
  extracted: ChecklistDocument,
  diffs: FieldDiff[]
): void {
  const mockMap = new Map<number, ChecklistItem>();
  for (const item of mock.checklist_items) {
    mockMap.set(item.id, item);
  }

  const extractedMap = new Map<number, ChecklistItem>();
  for (const item of extracted.checklist_items) {
    extractedMap.set(item.id, item);
  }

  // モックに存在する項目を比較
  for (const [id, mockItem] of mockMap) {
    const extractedItem = extractedMap.get(id);
    if (!extractedItem) {
      diffs.push({
        fieldPath: `checklist_items[${id}]`,
        type: "removed",
        expected: JSON.stringify(mockItem),
        actual: undefined,
      });
      continue;
    }

    compareChecklistItemFields(id, mockItem, extractedItem, diffs);
  }

  // 抽出データにのみ存在する項目（追加）
  for (const [id, extractedItem] of extractedMap) {
    if (!mockMap.has(id)) {
      diffs.push({
        fieldPath: `checklist_items[${id}]`,
        type: "added",
        expected: undefined,
        actual: JSON.stringify(extractedItem),
      });
    }
  }
}

function compareChecklistItemFields(
  id: number,
  mock: ChecklistItem,
  extracted: ChecklistItem,
  diffs: FieldDiff[]
): void {
  const prefix = `checklist_items[${id}]`;

  compareField(`${prefix}.category`, mock.category, extracted.category, diffs);
  compareField(`${prefix}.question`, mock.question, extracted.question, diffs);
  compareField(`${prefix}.options`, mock.options, extracted.options, diffs);
  compareField(`${prefix}.note`, mock.note ?? null, extracted.note ?? null, diffs);
  compareField(`${prefix}.note_sub`, mock.note_sub ?? null, extracted.note_sub ?? null, diffs);
  compareField(`${prefix}.warning`, mock.warning ?? null, extracted.warning ?? null, diffs);
  compareField(`${prefix}.example`, mock.example ?? null, extracted.example ?? null, diffs);
  compareField(
    `${prefix}.question_details`,
    mock.question_details ?? null,
    extracted.question_details ?? null,
    diffs
  );
  compareField(
    `${prefix}.requirements`,
    mock.requirements ?? null,
    extracted.requirements ?? null,
    diffs
  );
}

function compareContactInfo(
  mock: ChecklistDocument,
  extracted: ChecklistDocument,
  diffs: FieldDiff[]
): void {
  compareField("contact_info.note", mock.contact_info.note, extracted.contact_info.note, diffs);
  compareField(
    "contact_info.qr_code_info",
    mock.contact_info.qr_code_info,
    extracted.contact_info.qr_code_info,
    diffs
  );
}

function compareLegalConsent(
  mock: ChecklistDocument,
  extracted: ChecklistDocument,
  diffs: FieldDiff[]
): void {
  compareField("legal_consent.text", mock.legal_consent.text, extracted.legal_consent.text, diffs);
  compareField(
    "legal_consent.checked",
    mock.legal_consent.checked,
    extracted.legal_consent.checked,
    diffs
  );
}
