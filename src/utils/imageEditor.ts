// ─── HTML5 Canvas Image Editing Engine ───────────────────────────────────────
// Handles rotation (90° steps + fine straighten), horizontal/vertical flips,
// brightness/contrast/saturation adjustments, filter presets, and cropping.

export type ImageFilterPreset = "none" | "grayscale" | "bw-doc" | "warm";

export interface NormalizedCrop {
  /** Normalized 0..1 coordinates relative to the oriented (rotated + flipped) image */
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ImageEditState {
  rotate90: number; // 0, 90, 180, 270
  straighten: number; // -45 .. 45 degrees
  flipH: boolean;
  flipV: boolean;
  brightness: number; // 50 .. 150 (100 = default)
  contrast: number; // 50 .. 150 (100 = default)
  saturation: number; // 0 .. 200 (100 = default)
  filter: ImageFilterPreset;
  crop: NormalizedCrop | null;
}

export const DEFAULT_IMAGE_EDIT_STATE: ImageEditState = {
  rotate90: 0,
  straighten: 0,
  flipH: false,
  flipV: false,
  brightness: 100,
  contrast: 100,
  saturation: 100,
  filter: "none",
  crop: null,
};

export function isEditStateModified(state: ImageEditState): boolean {
  return (
    state.rotate90 !== 0 ||
    state.straighten !== 0 ||
    state.flipH ||
    state.flipV ||
    state.brightness !== 100 ||
    state.contrast !== 100 ||
    state.saturation !== 100 ||
    state.filter !== "none" ||
    state.crop !== null
  );
}

export function buildCssFilter(
  state: Pick<ImageEditState, "brightness" | "contrast" | "saturation" | "filter">
): string {
  const parts: string[] = [];

  if (state.brightness !== 100) {
    parts.push(`brightness(${state.brightness}%)`);
  }
  if (state.contrast !== 100) {
    parts.push(`contrast(${state.contrast}%)`);
  }
  if (state.saturation !== 100) {
    parts.push(`saturate(${state.saturation}%)`);
  }

  switch (state.filter) {
    case "grayscale":
      parts.push("grayscale(100%)");
      break;
    case "bw-doc":
      parts.push("grayscale(100%) contrast(145%) brightness(106%)");
      break;
    case "warm":
      parts.push("sepia(28%) saturate(118%)");
      break;
    case "none":
    default:
      break;
  }

  return parts.length > 0 ? parts.join(" ") : "none";
}

interface DecodedImage {
  source: ImageBitmap | HTMLImageElement;
  width: number;
  height: number;
  cleanup: () => void;
}

async function decodeImageBlob(blob: Blob): Promise<DecodedImage> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(blob);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => {
          try {
            bitmap.close();
          } catch {
            /* ignore */
          }
        },
      };
    } catch {
      // Fallback to HTMLImageElement
    }
  }

  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Failed to decode image"));
      el.src = objectUrl;
    });
    return {
      source: img,
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

function drawOrientedCanvas(
  source: ImageBitmap | HTMLImageElement,
  srcW: number,
  srcH: number,
  totalDegrees: number,
  flipH: boolean,
  flipV: boolean,
  cssFilter: string,
  maxDimension?: number
): HTMLCanvasElement {
  let drawSrcW = srcW;
  let drawSrcH = srcH;

  if (maxDimension && Math.max(srcW, srcH) > maxDimension) {
    const scale = maxDimension / Math.max(srcW, srcH);
    drawSrcW = Math.max(1, Math.round(srcW * scale));
    drawSrcH = Math.max(1, Math.round(srcH * scale));
  }

  const normalizedDeg = ((totalDegrees % 360) + 360) % 360;
  const rad = (normalizedDeg * Math.PI) / 180;
  const sin = Math.abs(Math.sin(rad));
  const cos = Math.abs(Math.cos(rad));

  const outW = Math.max(1, Math.round(drawSrcW * cos + drawSrcH * sin));
  const outH = Math.max(1, Math.round(drawSrcW * sin + drawSrcH * cos));

  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;

  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) {
    throw new Error("Unable to initialize 2D canvas context");
  }

  // White paper background for transparent areas or rotation corners
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, outW, outH);

  ctx.save();
  ctx.translate(outW / 2, outH / 2);
  if (normalizedDeg !== 0) {
    ctx.rotate(rad);
  }
  ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
  if (cssFilter && cssFilter !== "none") {
    ctx.filter = cssFilter;
  }
  ctx.drawImage(source, -drawSrcW / 2, -drawSrcH / 2, drawSrcW, drawSrcH);
  ctx.restore();

  return canvas;
}

/**
 * Generates an oriented (rotated + flipped) preview object URL for the cropper stage.
 * CSS filters (brightness/contrast/saturation/presets) are applied live in CSS for 60fps feedback.
 */
export async function renderOrientedPreviewUrl(
  sourceBlob: Blob,
  rotate90: number,
  straighten: number,
  flipH: boolean,
  flipV: boolean
): Promise<string> {
  const totalDegrees = rotate90 + straighten;
  if (totalDegrees === 0 && !flipH && !flipV) {
    return URL.createObjectURL(sourceBlob);
  }

  const decoded = await decodeImageBlob(sourceBlob);
  try {
    const canvas = drawOrientedCanvas(
      decoded.source,
      decoded.width,
      decoded.height,
      totalDegrees,
      flipH,
      flipV,
      "none",
      2400
    );

    const previewBlob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((b) => resolve(b), "image/jpeg", 0.9);
    });

    canvas.width = 0;
    canvas.height = 0;

    if (!previewBlob) {
      return URL.createObjectURL(sourceBlob);
    }
    return URL.createObjectURL(previewBlob);
  } finally {
    decoded.cleanup();
  }
}

/**
 * Renders the final full-resolution edited image (rotate, straighten, flip, filter, crop)
 * as a clean JPEG Blob ready for PDF generation.
 */
export async function renderEditedImageBlob(
  sourceBlob: Blob,
  state: ImageEditState,
  quality = 0.92
): Promise<{ blob: Blob; width: number; height: number }> {
  const decoded = await decodeImageBlob(sourceBlob);
  try {
    const totalDegrees = state.rotate90 + state.straighten;
    const cssFilter = buildCssFilter(state);

    const orientedCanvas = drawOrientedCanvas(
      decoded.source,
      decoded.width,
      decoded.height,
      totalDegrees,
      state.flipH,
      state.flipV,
      cssFilter
    );

    let outputCanvas = orientedCanvas;

    if (state.crop && state.crop.width > 0.01 && state.crop.height > 0.01) {
      const cropX = Math.max(0, Math.round(state.crop.x * orientedCanvas.width));
      const cropY = Math.max(0, Math.round(state.crop.y * orientedCanvas.height));
      const cropW = Math.max(
        1,
        Math.min(orientedCanvas.width - cropX, Math.round(state.crop.width * orientedCanvas.width))
      );
      const cropH = Math.max(
        1,
        Math.min(
          orientedCanvas.height - cropY,
          Math.round(state.crop.height * orientedCanvas.height)
        )
      );

      const croppedCanvas = document.createElement("canvas");
      croppedCanvas.width = cropW;
      croppedCanvas.height = cropH;

      const ctx = croppedCanvas.getContext("2d", { alpha: false });
      if (!ctx) {
        orientedCanvas.width = 0;
        orientedCanvas.height = 0;
        throw new Error("Unable to initialize 2D canvas context for crop");
      }

      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, cropW, cropH);
      ctx.drawImage(orientedCanvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);

      orientedCanvas.width = 0;
      orientedCanvas.height = 0;
      outputCanvas = croppedCanvas;
    }

    const finalWidth = outputCanvas.width;
    const finalHeight = outputCanvas.height;

    const resultBlob = await new Promise<Blob | null>((resolve) => {
      outputCanvas.toBlob((b) => resolve(b), "image/jpeg", quality);
    });

    outputCanvas.width = 0;
    outputCanvas.height = 0;

    if (!resultBlob) {
      throw new Error("Failed to encode edited image");
    }

    return {
      blob: resultBlob,
      width: finalWidth,
      height: finalHeight,
    };
  } finally {
    decoded.cleanup();
  }
}
