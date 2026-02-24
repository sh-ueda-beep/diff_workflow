import * as React from "react";
import { cn } from "@/lib/utils";

interface FieldDiff {
  fieldPath: string;
  type: "modified" | "added" | "removed" | "unchanged";
  expected: unknown;
  actual: unknown;
}

interface DiffSummary {
  total: number;
  unchanged: number;
  modified: number;
  added: number;
  removed: number;
}

interface DiffResultDisplayProps {
  output: Record<string, unknown>;
}

const diffTypeStyles: Record<string, { bg: string; border: string; badge: string; label: string }> = {
  modified: { bg: "bg-yellow-50", border: "border-yellow-300", badge: "bg-yellow-100 text-yellow-800", label: "変更" },
  added: { bg: "bg-blue-50", border: "border-blue-300", badge: "bg-blue-100 text-blue-800", label: "追加" },
  removed: { bg: "bg-red-50", border: "border-red-300", badge: "bg-red-100 text-red-800", label: "削除" },
  unchanged: { bg: "bg-green-50", border: "border-green-300", badge: "bg-green-100 text-green-800", label: "一致" },
};

function formatValue(value: unknown): string {
  if (value === null || value === undefined) return "(なし)";
  if (typeof value === "string") return value;
  if (typeof value === "boolean") return value ? "はい" : "いいえ";
  if (typeof value === "number") return String(value);
  return JSON.stringify(value, null, 2);
}

function extractChecklistInfo(diff: FieldDiff): { id: string; field: string } | null {
  const match = diff.fieldPath.match(/^checklist_items\[(\d+)\]\.(.+)$/);
  if (!match) return null;
  return { id: match[1], field: match[2] };
}

function DiffSummaryBadges({ summary }: { summary: DiffSummary }) {
  return (
    <div className="flex flex-wrap gap-2 mb-4">
      <span className={cn("px-2 py-1 rounded text-sm font-medium", diffTypeStyles.unchanged.badge)}>
        一致: {summary.unchanged}
      </span>
      <span className={cn("px-2 py-1 rounded text-sm font-medium", diffTypeStyles.modified.badge)}>
        変更: {summary.modified}
      </span>
      <span className={cn("px-2 py-1 rounded text-sm font-medium", diffTypeStyles.added.badge)}>
        追加: {summary.added}
      </span>
      <span className={cn("px-2 py-1 rounded text-sm font-medium", diffTypeStyles.removed.badge)}>
        削除: {summary.removed}
      </span>
      <span className="px-2 py-1 rounded text-sm font-medium bg-gray-100 text-gray-700">
        合計: {summary.total}
      </span>
    </div>
  );
}

function DiffItem({ diff }: { diff: FieldDiff }) {
  const style = diffTypeStyles[diff.type];

  return (
    <div className={cn("p-3 rounded border mb-2", style.bg, style.border)}>
      <div className="flex items-center gap-2 mb-1">
        <span className={cn("px-1.5 py-0.5 rounded text-xs font-medium", style.badge)}>
          {style.label}
        </span>
        <span className="text-sm font-mono text-gray-600">{diff.fieldPath}</span>
      </div>
      {diff.type === "modified" && (
        <div className="mt-2 space-y-1 text-sm">
          <div className="flex gap-2">
            <span className="text-red-600 font-medium min-w-[4rem]">変更前:</span>
            <span className="text-gray-700 whitespace-pre-wrap">{formatValue(diff.expected)}</span>
          </div>
          <div className="flex gap-2">
            <span className="text-green-600 font-medium min-w-[4rem]">変更後:</span>
            <span className="text-gray-700 whitespace-pre-wrap">{formatValue(diff.actual)}</span>
          </div>
        </div>
      )}
      {diff.type === "added" && (
        <div className="mt-2 text-sm">
          <span className="text-blue-600 font-medium">追加内容: </span>
          <span className="text-gray-700 whitespace-pre-wrap">{formatValue(diff.actual)}</span>
        </div>
      )}
      {diff.type === "removed" && (
        <div className="mt-2 text-sm">
          <span className="text-red-600 font-medium">削除内容: </span>
          <span className="text-gray-700 whitespace-pre-wrap">{formatValue(diff.expected)}</span>
        </div>
      )}
    </div>
  );
}

export function DiffResultDisplay({ output }: DiffResultDisplayProps) {
  const summary = output.summary as DiffSummary | undefined;
  const diffs = output.diffs as FieldDiff[] | undefined;

  if (!summary || !diffs) {
    return (
      <div className="p-3 text-sm text-gray-500">
        差分結果データの形式が不正です。
      </div>
    );
  }

  const changedDiffs = diffs.filter((d) => d.type !== "unchanged");
  const [showUnchanged, setShowUnchanged] = React.useState(false);
  const unchangedDiffs = diffs.filter((d) => d.type === "unchanged");

  // チェックリスト項目をIDでグループ化
  const checklistGroups = new Map<string, FieldDiff[]>();
  const otherDiffs: FieldDiff[] = [];

  for (const diff of changedDiffs) {
    const info = extractChecklistInfo(diff);
    if (info) {
      const existing = checklistGroups.get(info.id) || [];
      existing.push(diff);
      checklistGroups.set(info.id, existing);
    } else {
      otherDiffs.push(diff);
    }
  }

  return (
    <div className="p-4">
      <h3 className="text-lg font-semibold mb-3">差分比較結果</h3>
      <DiffSummaryBadges summary={summary} />

      {changedDiffs.length === 0 ? (
        <div className="p-4 bg-green-50 border border-green-300 rounded text-green-800 text-sm">
          すべてのフィールドが一致しています。差分はありません。
        </div>
      ) : (
        <>
          {otherDiffs.length > 0 && (
            <div className="mb-4">
              <h4 className="text-sm font-semibold text-gray-700 mb-2">ドキュメント情報・その他</h4>
              {otherDiffs.map((diff, i) => (
                <DiffItem key={i} diff={diff} />
              ))}
            </div>
          )}

          {checklistGroups.size > 0 && (
            <div>
              <h4 className="text-sm font-semibold text-gray-700 mb-2">チェックリスト項目</h4>
              {Array.from(checklistGroups.entries()).map(([id, groupDiffs]) => (
                <div key={id} className="mb-3">
                  <h5 className="text-sm font-medium text-gray-600 mb-1">
                    項目 #{id}
                  </h5>
                  {groupDiffs.map((diff, i) => (
                    <DiffItem key={i} diff={diff} />
                  ))}
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {unchangedDiffs.length > 0 && (
        <div className="mt-4">
          <button
            type="button"
            className="text-sm text-gray-500 hover:text-gray-700 underline"
            onClick={() => setShowUnchanged(!showUnchanged)}
          >
            {showUnchanged ? "一致項目を非表示" : `一致項目を表示 (${unchangedDiffs.length}件)`}
          </button>
          {showUnchanged && (
            <div className="mt-2">
              {unchangedDiffs.map((diff, i) => (
                <DiffItem key={i} diff={diff} />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
