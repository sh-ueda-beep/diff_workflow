import { CheckCircle, AlertTriangle, Layers, Sparkles } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

interface CompareResult {
  identical: boolean;
  diffImageBase64: string | null;
  metrics: {
    norm: number;
    diffPixelCount: number;
    diffPercentage: number;
    imageSize: { width: number; height: number };
  } | null;
}

interface ImageDiffResultProps {
  result: CompareResult;
  analysisText?: string;
  isAnalyzing?: boolean;
  className?: string;
}

function StatItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center gap-1.5 text-sm">
      <span className="text-muted-foreground">{label}:</span>
      <span className="font-semibold">{value}</span>
    </div>
  );
}

export function ImageDiffResult({ result, analysisText, isAnalyzing, className }: ImageDiffResultProps) {
  if (result.identical) {
    return (
      <div className={cn("rounded-lg border border-green-300 bg-green-50 p-6", className)}>
        <div className="flex items-center gap-2 text-green-800">
          <CheckCircle className="size-5" />
          <span className="font-semibold">画像は同一です</span>
        </div>
        <p className="mt-2 text-sm text-green-700">
          2枚の画像にピクセルレベルの差分は検出されませんでした。
        </p>
      </div>
    );
  }

  return (
    <div className={cn("flex gap-6", className)}>
      {/* 差分画像カード */}
      <div className="flex-1 min-w-0 rounded-xl border overflow-hidden">
        <div className="flex items-center gap-2 h-12 px-5 bg-muted/50 border-b">
          <Layers className="size-[18px] text-primary" />
          <span className="text-sm font-semibold">差分画像</span>
          <div className="flex-1" />
          {result.metrics && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-red-50 text-[11px] font-semibold text-red-600">
              <span className="size-1.5 rounded-full bg-red-500" />
              {result.metrics.diffPixelCount.toLocaleString()}px 差分
            </span>
          )}
        </div>
        <div className="p-5 flex flex-col items-center gap-3">
          {result.diffImageBase64 ? (
            <img
              src={`data:image/png;base64,${result.diffImageBase64}`}
              alt="差分画像"
              className="w-full max-h-72 object-contain rounded-md border"
            />
          ) : (
            <div className="w-full h-48 rounded-md bg-muted/50 flex flex-col items-center justify-center gap-2 text-muted-foreground">
              <AlertTriangle className="size-8" />
              <span className="text-sm">差分画像を生成できませんでした</span>
            </div>
          )}
          {result.metrics && (
            <div className="flex flex-wrap justify-center gap-4 w-full pt-2">
              <StatItem label="一致度" value={`${(100 - result.metrics.diffPercentage).toFixed(1)}%`} />
              <StatItem label="差分割合" value={`${result.metrics.diffPercentage.toFixed(2)}%`} />
              <StatItem label="サイズ" value={`${result.metrics.imageSize.width}x${result.metrics.imageSize.height}`} />
            </div>
          )}
        </div>
      </div>

      {/* AI分析レポートカード */}
      <div className="flex-1 min-w-0 rounded-xl border overflow-hidden">
        <div className="flex items-center gap-2 h-12 px-5 bg-blue-50 border-b">
          <Sparkles className="size-[18px] text-blue-600" />
          <span className="text-sm font-semibold text-blue-600">AI分析レポート</span>
        </div>
        <div className="p-5">
          {analysisText ? (
            <div className="space-y-4">
              <p className="text-sm leading-relaxed whitespace-pre-wrap">{analysisText}</p>
              {isAnalyzing && (
                <div className="flex items-center gap-2 text-muted-foreground">
                  <Spinner className="size-4" />
                  <span className="text-xs">分析中...</span>
                </div>
              )}
            </div>
          ) : isAnalyzing ? (
            <div className="h-48 flex items-center justify-center gap-3 text-muted-foreground">
              <Spinner className="size-5" />
              <span className="text-sm">AI分析を実行しています...</span>
            </div>
          ) : (
            <div className="h-48 flex items-center justify-center text-sm text-muted-foreground">
              AI分析結果がありません
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
