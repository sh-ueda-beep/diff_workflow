import sharp from "sharp";
import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";

export interface ImageCompareResult {
  identical: boolean;
  diffImageBuffer: Buffer | null;
  metrics: {
    norm: number;
    diffPixelCount: number;
    diffPercentage: number;
    imageSize: { width: number; height: number };
  };
}

export async function compareImages(
  image1Buffer: Buffer,
  image2Buffer: Buffer
): Promise<ImageCompareResult> {
  const img1Meta = await sharp(image1Buffer).metadata();
  const img2Meta = await sharp(image2Buffer).metadata();

  const targetWidth = Math.min(img1Meta.width!, img2Meta.width!);
  const targetHeight = Math.min(img1Meta.height!, img2Meta.height!);

  const raw1 = await sharp(image1Buffer)
    .resize(targetWidth, targetHeight, { fit: "fill" })
    .ensureAlpha()
    .raw()
    .toBuffer();

  const raw2 = await sharp(image2Buffer)
    .resize(targetWidth, targetHeight, { fit: "fill" })
    .ensureAlpha()
    .raw()
    .toBuffer();

  const diffPng = new PNG({ width: targetWidth, height: targetHeight });

  const diffPixelCount = pixelmatch(
    new Uint8Array(raw1),
    new Uint8Array(raw2),
    new Uint8Array(diffPng.data.buffer, diffPng.data.byteOffset, diffPng.data.byteLength),
    targetWidth,
    targetHeight,
    { threshold: 0.1 }
  );

  const totalPixels = targetWidth * targetHeight;
  const diffPercentage = (diffPixelCount / totalPixels) * 100;
  const identical = diffPixelCount === 0;

  let norm = 0;
  if (!identical) {
    let sumSqDiff = 0;
    for (let i = 0; i < raw1.length; i += 4) {
      const dr = raw1[i] - raw2[i];
      const dg = raw1[i + 1] - raw2[i + 1];
      const db = raw1[i + 2] - raw2[i + 2];
      sumSqDiff += dr * dr + dg * dg + db * db;
    }
    norm = Math.sqrt(sumSqDiff);
  }

  let diffImageBuffer: Buffer | null = null;
  if (!identical) {
    diffImageBuffer = PNG.sync.write(diffPng);
  }

  return {
    identical,
    diffImageBuffer,
    metrics: {
      norm,
      diffPixelCount,
      diffPercentage,
      imageSize: { width: targetWidth, height: targetHeight },
    },
  };
}
