import { compareImages } from "./image-compare.js";

interface LambdaEvent {
  body?: string;
  isBase64Encoded?: boolean;
  headers?: Record<string, string>;
}

interface LambdaResponse {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

export async function handler(event: LambdaEvent): Promise<LambdaResponse> {
  const corsHeaders = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };

  try {
    // OPTIONSリクエスト（CORS preflight）
    if ((event as Record<string, unknown>).httpMethod === "OPTIONS" ||
        (event as Record<string, unknown>).requestContext &&
        ((event as Record<string, unknown>).requestContext as Record<string, unknown>).http &&
        (((event as Record<string, unknown>).requestContext as Record<string, unknown>).http as Record<string, unknown>).method === "OPTIONS") {
      return { statusCode: 200, headers: corsHeaders, body: "" };
    }

    const body = event.isBase64Encoded
      ? JSON.parse(Buffer.from(event.body!, "base64").toString())
      : JSON.parse(event.body!);

    const { image1Base64, image2Base64 } = body;

    if (!image1Base64 || !image2Base64) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ error: "image1Base64 と image2Base64 が必要です" }),
      };
    }

    // Base64からBufferに変換
    const image1Buffer = Buffer.from(image1Base64, "base64");
    const image2Buffer = Buffer.from(image2Base64, "base64");

    // 画像比較を実行
    const compareResult = await compareImages(image1Buffer, image2Buffer);

    // 差分画像をBase64に変換
    const diffImageBase64 = compareResult.diffImageBuffer
      ? compareResult.diffImageBuffer.toString("base64")
      : null;

    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify({
        identical: compareResult.identical,
        diffImageBase64,
        metrics: compareResult.metrics,
      }),
    };
  } catch (err) {
    console.error("Error:", err);
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({
        error: err instanceof Error ? err.message : "Internal server error",
      }),
    };
  }
}
