import { useState, useCallback, useEffect } from "react";
import { fetchAuthSession } from "aws-amplify/auth";
import { Scan, RotateCcw, FileImage, Images, ClipboardCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
import { ImageUploadArea } from "@/components/ai-elements/image-upload-area";
import { ImageDiffResult } from "@/components/ai-elements/image-diff-result";
import { DiffResultDisplay } from "@/components/ai-elements/diff-result-display";
import { cn } from "@/lib/utils";
import outputs from "../amplify_outputs.json";

const IMAGE_COMPARE_API_URL = outputs.custom?.imageCompareApiUrl;
const AGENT_ARN = outputs.custom?.agentRuntimeArn;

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

// AgentCore SSEストリームを読み取る共通ヘルパー
async function readAgentCoreSse(
  res: Response,
  onText: (text: string) => void,
  onToolResult?: (result: Record<string, unknown>) => void,
) {
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let textBuffer = "";
  let sseEventName = "";
  let lineBuf = ""; // チャンクをまたぐ不完全行のバッファ

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    // 前回の残りと結合してから行分割
    lineBuf += decoder.decode(value, { stream: true });
    const lines = lineBuf.split("\n");
    // 最後の要素は不完全行の可能性があるので次回に持ち越し
    lineBuf = lines.pop() ?? "";

    for (const line of lines) {
      if (line.startsWith("event: ")) {
        sseEventName = line.slice(7).trim();
        continue;
      }
      if (!line.startsWith("data: ")) continue;
      const data = line.slice(6);
      if (data === "[DONE]") continue;

      const parsed = JSON.parse(data);

      if (sseEventName === "tool_result" && onToolResult) {
        try {
          const toolResult = typeof parsed.result === "string"
            ? JSON.parse(parsed.result)
            : parsed.result;
          if (toolResult?.summary && toolResult?.diffs) {
            onToolResult(toolResult);
          }
        } catch {
          // JSON解析失敗時はスキップ
        }
        sseEventName = "";
        continue;
      }

      if (parsed.text) {
        textBuffer += parsed.text;
        onText(textBuffer);
      }
      sseEventName = "";
    }
  }
}

// Base64画像をcanvasでリサイズ・JPEG圧縮する
function resizeImageBase64(
  base64: string,
  maxWidth = 1200,
  quality = 0.8,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      let { width, height } = img;
      if (width > maxWidth) {
        height = Math.round(height * (maxWidth / width));
        width = maxWidth;
      }
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(img, 0, 0, width, height);
      // data:image/jpeg;base64,... から先頭を除去
      const dataUrl = canvas.toDataURL("image/jpeg", quality);
      resolve(dataUrl.split(",")[1]);
    };
    img.onerror = reject;
    img.src = `data:image/png;base64,${base64}`;
  });
}

type TabType = "image-compare" | "checklist-compare";

// ステップインジケーター
function StepIndicator({ currentStep }: { currentStep: 1 | 2 | 3 }) {
  const steps = [
    { num: 1, label: "画像をアップロード" },
    { num: 2, label: "比較実行" },
    { num: 3, label: "結果確認" },
  ];

  return (
    <div className="flex items-center gap-2 w-full">
      {steps.map((step, i) => (
        <div key={step.num} className="contents">
          <div className={cn(
            "flex items-center justify-center size-7 rounded-full text-[13px] font-semibold shrink-0",
            step.num <= currentStep
              ? "bg-blue-600 text-white"
              : "bg-muted text-muted-foreground"
          )}>
            {step.num}
          </div>
          <span className={cn(
            "text-sm shrink-0",
            step.num <= currentStep
              ? "font-semibold text-blue-600"
              : "font-medium text-muted-foreground"
          )}>
            {step.label}
          </span>
          {i < steps.length - 1 && (
            <div className="flex-1 h-0.5 bg-border" />
          )}
        </div>
      ))}
    </div>
  );
}

// アップロードカード（ヘッダー付き）
function UploadCard({
  label,
  badge,
  file,
  previewUrl,
  onFileChange,
}: {
  label: string;
  badge: string;
  file: File | null;
  previewUrl: string | null;
  onFileChange: (file: File | null) => void;
}) {
  return (
    <div className="flex-1 min-w-0 rounded-xl border-[1.5px] overflow-hidden">
      <div className="flex items-center gap-2 h-12 px-5 bg-muted/50 border-b">
        <FileImage className="size-[18px] text-blue-600" />
        <span className="text-sm font-semibold">{label}</span>
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-blue-50 text-[11px] font-semibold text-blue-600">
          {badge}
        </span>
      </div>
      <ImageUploadArea
        file={file}
        previewUrl={previewUrl}
        onFileChange={onFileChange}
      />
    </div>
  );
}

function App() {
  const [activeTab, setActiveTab] = useState<TabType>("image-compare");

  // 画像比較の状態
  const [image1, setImage1] = useState<File | null>(null);
  const [image2, setImage2] = useState<File | null>(null);
  const [preview1, setPreview1] = useState<string | null>(null);
  const [preview2, setPreview2] = useState<string | null>(null);
  const [isComparing, setIsComparing] = useState(false);
  const [result, setResult] = useState<CompareResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [imageAnalysisText, setImageAnalysisText] = useState("");
  const [isAnalyzing, setIsAnalyzing] = useState(false);

  // OCRチェックリスト比較の状態
  const [ocrImage, setOcrImage] = useState<File | null>(null);
  const [ocrPreview, setOcrPreview] = useState<string | null>(null);
  const [isOcrProcessing, setIsOcrProcessing] = useState(false);
  const [ocrStreamText, setOcrStreamText] = useState("");
  const [ocrToolResult, setOcrToolResult] = useState<Record<string, unknown> | null>(null);
  const [ocrError, setOcrError] = useState<string | null>(null);

  const canCompare = image1 !== null && image2 !== null && !isComparing && !isAnalyzing;
  const canOcrCompare = ocrImage !== null && !isOcrProcessing;

  // 画像比較のステップ判定
  const imageStep: 1 | 2 | 3 = result ? 3 : (image1 && image2) ? 2 : 1;

  const handleImage1Change = useCallback((file: File | null) => {
    if (preview1) URL.revokeObjectURL(preview1);
    setImage1(file);
    setPreview1(file ? URL.createObjectURL(file) : null);
    setResult(null);
    setError(null);
    setImageAnalysisText("");
    setIsAnalyzing(false);
  }, [preview1]);

  const handleImage2Change = useCallback((file: File | null) => {
    if (preview2) URL.revokeObjectURL(preview2);
    setImage2(file);
    setPreview2(file ? URL.createObjectURL(file) : null);
    setResult(null);
    setError(null);
    setImageAnalysisText("");
    setIsAnalyzing(false);
  }, [preview2]);

  const handleOcrImageChange = useCallback((file: File | null) => {
    if (ocrPreview) URL.revokeObjectURL(ocrPreview);
    setOcrImage(file);
    setOcrPreview(file ? URL.createObjectURL(file) : null);
    setOcrStreamText("");
    setOcrToolResult(null);
    setOcrError(null);
  }, [ocrPreview]);

  const handleReset = () => {
    if (preview1) URL.revokeObjectURL(preview1);
    if (preview2) URL.revokeObjectURL(preview2);
    setImage1(null);
    setImage2(null);
    setPreview1(null);
    setPreview2(null);
    setResult(null);
    setError(null);
    setImageAnalysisText("");
    setIsAnalyzing(false);
  };

  useEffect(() => {
    return () => {
      if (preview1) URL.revokeObjectURL(preview1);
      if (preview2) URL.revokeObjectURL(preview2);
      if (ocrPreview) URL.revokeObjectURL(ocrPreview);
    };
  }, []);

  // AgentCore SSEリクエストを送信する共通ヘルパー
  const sendAgentCoreSse = async (
    accessToken: string,
    body: Record<string, unknown>,
  ): Promise<Response> => {
    const url = `https://bedrock-agentcore.ap-northeast-1.amazonaws.com/runtimes/${encodeURIComponent(AGENT_ARN!)}/invocations?qualifier=DEFAULT`;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${accessToken}`,
        "Content-Type": "application/json",
        "Accept": "text/event-stream",
        "x-amzn-bedrock-agentcore-runtime-session-id": crypto.randomUUID(),
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      throw new Error(`AgentCore エラー (${res.status})`);
    }
    return res;
  };

  // 画像比較処理（2段階: Lambda → AgentCore SSE）
  const handleCompare = async () => {
    if (!image1 || !image2) return;

    setIsComparing(true);
    setResult(null);
    setError(null);
    setImageAnalysisText("");
    setIsAnalyzing(false);

    try {
      const session = await fetchAuthSession();
      const accessToken = session.tokens?.accessToken?.toString();

      const toBase64 = (file: File): Promise<string> =>
        new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => {
            const dataUrl = reader.result as string;
            resolve(dataUrl.split(",")[1]);
          };
          reader.onerror = reject;
          reader.readAsDataURL(file);
        });

      const [image1Base64, image2Base64] = await Promise.all([
        toBase64(image1),
        toBase64(image2),
      ]);

      // ステージ1: Lambda で画像比較（ピクセル比較のみ）
      const response = await fetch(`${IMAGE_COMPARE_API_URL}/compare-images`, {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ image1Base64, image2Base64 }),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => null);
        throw new Error(errorData?.error || `サーバーエラーが発生しました (${response.status})`);
      }

      const data: CompareResult = await response.json();
      setResult(data);
      setIsComparing(false);

      // ステージ2: 差分がある場合、AgentCore SSE でAI分析
      if (!data.identical && accessToken) {
        setIsAnalyzing(true);
        try {
          const metrics = data.metrics;
          const metricsText = metrics
            ? `差分メトリクス:\n- 差分ピクセル数: ${metrics.diffPixelCount}\n- 差分割合: ${metrics.diffPercentage.toFixed(2)}%\n- ノルム値: ${metrics.norm.toFixed(2)}\n- 画像サイズ: ${metrics.imageSize.width}x${metrics.imageSize.height}`
            : "";

          // AgentCore送信前にリサイズ・JPEG圧縮（ボディサイズ削減）
          // 424エラー回避のため比較先画像1枚のみ送信し、メトリクスで差分情報を補完
          const resized2 = await resizeImageBase64(image2Base64);

          const res = await sendAgentCoreSse(accessToken, {
            prompt: `以下の画像は比較先の画像です。比較元との間にピクセルレベルの差分が検出されました。\n\n${metricsText}\n\n画像の内容を確認し、差分メトリクスを踏まえて変更箇所の概要と影響を簡潔に報告してください。`,
            mode: "image-diff",
            images: [{ type: "image/jpeg", data: resized2 }],
          });

          await readAgentCoreSse(res, (text) => setImageAnalysisText(text));
        } catch (err) {
          setError(err instanceof Error ? err.message : "AI分析中にエラーが発生しました。");
        } finally {
          setIsAnalyzing(false);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "予期しないエラーが発生しました。再試行してください。");
      setIsComparing(false);
    }
  };

  // OCRチェックリスト比較処理
  const handleOcrCompare = async () => {
    if (!ocrImage) return;

    setIsOcrProcessing(true);
    setOcrStreamText("");
    setOcrToolResult(null);
    setOcrError(null);

    try {
      const session = await fetchAuthSession();
      const accessToken = session.tokens?.accessToken?.toString();

      const imageBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const dataUrl = reader.result as string;
          resolve(dataUrl.split(",")[1]);
        };
        reader.onerror = reject;
        reader.readAsDataURL(ocrImage);
      });

      const res = await sendAgentCoreSse(accessToken!, {
        prompt: "添付の画像を解析して、モックデータとの差分を検出してください。",
        mode: "checklist",
        images: [{ type: "image/png", data: imageBase64 }],
      });

      await readAgentCoreSse(
        res,
        (text) => setOcrStreamText(text),
        (toolResult) => setOcrToolResult(toolResult),
      );
    } catch (err) {
      setOcrError(err instanceof Error ? err.message : "予期しないエラーが発生しました。再試行してください。");
    } finally {
      setIsOcrProcessing(false);
    }
  };

  return (
    <div className="min-h-screen bg-background">
      {/* ヘッダー */}
      <header className="flex items-center h-[72px] px-12 border-b">
        <h1 className="text-2xl font-semibold tracking-tight">画像比較ワークフロー</h1>
      </header>

      {/* コンテンツ */}
      <div className="max-w-[1104px] mx-auto px-12 py-12 space-y-8">
        {/* タブ切替 */}
        <div className="flex gap-1 border-b">
          <button
            type="button"
            className={cn(
              "flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors",
              activeTab === "image-compare"
                ? "border-blue-600 text-blue-600"
                : "border-transparent text-muted-foreground hover:text-foreground"
            )}
            onClick={() => setActiveTab("image-compare")}
          >
            <Images className="size-4" />
            画像比較
          </button>
          <button
            type="button"
            className={cn(
              "flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors",
              activeTab === "checklist-compare"
                ? "border-blue-600 text-blue-600"
                : "border-transparent text-muted-foreground hover:text-foreground"
            )}
            onClick={() => setActiveTab("checklist-compare")}
          >
            <ClipboardCheck className="size-4" />
            チェックシート比較
          </button>
        </div>

        {/* 画像比較タブ */}
        {activeTab === "image-compare" && (
          <div className="space-y-8">
            {/* ステップインジケーター */}
            <StepIndicator currentStep={imageStep} />

            {/* アップロード行 */}
            <div className="flex gap-6">
              <UploadCard
                label="比較元"
                badge="Source"
                file={image1}
                previewUrl={preview1}
                onFileChange={handleImage1Change}
              />
              <UploadCard
                label="比較先"
                badge="Target"
                file={image2}
                previewUrl={preview2}
                onFileChange={handleImage2Change}
              />
            </div>

            {/* アクションボタン */}
            <div className="flex justify-center gap-4">
              <Button
                size="lg"
                disabled={!canCompare}
                onClick={handleCompare}
                className="h-[52px] px-10 text-base bg-blue-600 hover:bg-blue-700"
              >
                {isComparing ? (
                  <>
                    <Spinner className="size-5" />
                    比較中...
                  </>
                ) : (
                  <>
                    <Scan className="size-5" />
                    比較を実行
                  </>
                )}
              </Button>
              <Button
                variant="outline"
                size="lg"
                onClick={handleReset}
                className="h-[52px] px-8 text-[15px]"
              >
                <RotateCcw className="size-[18px]" />
                リセット
              </Button>
            </div>

            {/* エラー */}
            {error && (
              <Alert variant="destructive">
                <AlertTitle>エラー</AlertTitle>
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            {/* 比較結果 */}
            {(result || isComparing) && (
              <>
                {/* セクション区切り */}
                <div className="flex items-center gap-4">
                  <div className="flex-1 h-px bg-border" />
                  <span className="text-xs font-semibold tracking-wider text-muted-foreground">比較結果</span>
                  <div className="flex-1 h-px bg-border" />
                </div>

                {isComparing && !result && (
                  <div className="flex items-center justify-center gap-3 py-16 text-muted-foreground">
                    <Spinner className="size-5" />
                    <span className="text-sm">画像を比較しています...</span>
                  </div>
                )}

                {result && (
                  <ImageDiffResult
                    result={result}
                    analysisText={imageAnalysisText}
                    isAnalyzing={isAnalyzing}
                  />
                )}
              </>
            )}
          </div>
        )}

        {/* チェックシート比較タブ */}
        {activeTab === "checklist-compare" && (
          <div className="space-y-8">
            <div className="flex gap-6">
              <UploadCard
                label="チェックシート画像"
                badge="OCR"
                file={ocrImage}
                previewUrl={ocrPreview}
                onFileChange={handleOcrImageChange}
              />
              <div className="flex-1 min-w-0" />
            </div>

            <div className="flex justify-center gap-4">
              <Button
                size="lg"
                disabled={!canOcrCompare}
                onClick={handleOcrCompare}
                className="h-[52px] px-10 text-base bg-blue-600 hover:bg-blue-700"
              >
                {isOcrProcessing ? (
                  <>
                    <Spinner className="size-5" />
                    解析中...
                  </>
                ) : (
                  <>
                    <Scan className="size-5" />
                    チェックシートを解析する
                  </>
                )}
              </Button>
            </div>

            {ocrError && (
              <Alert variant="destructive">
                <AlertTitle>エラー</AlertTitle>
                <AlertDescription>{ocrError}</AlertDescription>
              </Alert>
            )}

            {ocrStreamText && (
              <div>
                <div className="flex items-center gap-4 mb-6">
                  <div className="flex-1 h-px bg-border" />
                  <span className="text-xs font-semibold tracking-wider text-muted-foreground">解析結果</span>
                  <div className="flex-1 h-px bg-border" />
                </div>
                <div className="rounded-xl border overflow-hidden">
                  <div className="flex items-center gap-2 h-12 px-5 bg-blue-50 border-b">
                    <span className="text-sm font-semibold text-blue-600">AI 応答</span>
                  </div>
                  <div className="p-5 text-sm whitespace-pre-wrap leading-relaxed">
                    {ocrStreamText}
                  </div>
                </div>
              </div>
            )}

            {ocrToolResult && (
              <DiffResultDisplay output={ocrToolResult} />
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default App;
