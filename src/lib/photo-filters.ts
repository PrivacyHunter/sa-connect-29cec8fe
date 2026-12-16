/**
 * Snapchat-style photo filters.
 *
 * Each filter is defined once as numeric adjustments; from that we derive
 * both the CSS `filter` string used for live previews and the canvas
 * rendering used to bake the filter into the actual file that gets sent /
 * posted. Baking happens on a <canvas>: `ctx.filter` where supported, with
 * a per-pixel fallback (older Safari) so the uploaded photo is filtered
 * everywhere, not just previewed with CSS.
 */

export type PhotoFilterId =
  "normal" | "vivid" | "mono" | "warm" | "cool" | "vintage" | "beauty" | "noir" | "fade" | "sunset";

export interface PhotoFilterAdjustments {
  brightness: number;
  contrast: number;
  saturate: number;
  /** 0..1 */
  grayscale: number;
  /** 0..1 */
  sepia: number;
  /** degrees */
  hueRotate: number;
}

export interface PhotoFilter {
  id: PhotoFilterId;
  label: string;
  adjustments: PhotoFilterAdjustments;
  /** Colour wash blended over the photo (soft-light). */
  tint?: { color: string; alpha: number };
  /** Beauty/glow: a blurred, brightened copy screened over the base. */
  glow?: boolean;
}

const base: PhotoFilterAdjustments = {
  brightness: 1,
  contrast: 1,
  saturate: 1,
  grayscale: 0,
  sepia: 0,
  hueRotate: 0,
};

export const PHOTO_FILTERS: PhotoFilter[] = [
  { id: "normal", label: "Normal", adjustments: { ...base } },
  {
    id: "vivid",
    label: "Vivid",
    adjustments: { ...base, brightness: 1.05, contrast: 1.15, saturate: 1.6 },
  },
  {
    id: "mono",
    label: "Mono",
    adjustments: { ...base, brightness: 1.02, contrast: 1.1, grayscale: 1 },
  },
  {
    id: "warm",
    label: "Warm",
    adjustments: { ...base, brightness: 1.05, saturate: 1.2, sepia: 0.35, hueRotate: -10 },
    tint: { color: "#ff9a3c", alpha: 0.35 },
  },
  {
    id: "cool",
    label: "Cool",
    adjustments: { ...base, brightness: 1.03, contrast: 1.05, saturate: 0.95 },
    tint: { color: "#4a7dff", alpha: 0.35 },
  },
  {
    id: "vintage",
    label: "Vintage",
    adjustments: { ...base, brightness: 1.08, contrast: 0.9, saturate: 0.75, sepia: 0.55 },
    tint: { color: "#8a5a2b", alpha: 0.25 },
  },
  {
    id: "beauty",
    label: "Beauty",
    adjustments: { ...base, brightness: 1.12, contrast: 0.95, saturate: 1.15 },
    glow: true,
  },
  {
    id: "noir",
    label: "Noir",
    adjustments: { ...base, brightness: 0.95, contrast: 1.35, grayscale: 1 },
  },
  {
    id: "fade",
    label: "Fade",
    adjustments: { ...base, brightness: 1.1, contrast: 0.8, saturate: 0.7 },
  },
  {
    id: "sunset",
    label: "Sunset",
    adjustments: { ...base, brightness: 1.05, saturate: 1.5, sepia: 0.3, hueRotate: -15 },
    tint: { color: "#ff5a3c", alpha: 0.3 },
  },
];

export function getPhotoFilter(id: PhotoFilterId | string): PhotoFilter {
  return PHOTO_FILTERS.find((f) => f.id === id) ?? (PHOTO_FILTERS[0] as PhotoFilter);
}

/** CSS filter string for live previews (img / thumbnail style). */
export function photoFilterCss(filter: PhotoFilter): string {
  const a = filter.adjustments;
  const parts: string[] = [];
  if (a.brightness !== 1) parts.push(`brightness(${a.brightness})`);
  if (a.contrast !== 1) parts.push(`contrast(${a.contrast})`);
  if (a.saturate !== 1) parts.push(`saturate(${a.saturate})`);
  if (a.grayscale > 0) parts.push(`grayscale(${a.grayscale})`);
  if (a.sepia > 0) parts.push(`sepia(${a.sepia})`);
  if (a.hueRotate !== 0) parts.push(`hue-rotate(${a.hueRotate}deg)`);
  return parts.length ? parts.join(" ") : "none";
}

function clamp255(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

/**
 * Apply the adjustments to raw RGBA pixels in place. Used as the canvas
 * fallback where `ctx.filter` is unsupported, and unit-tested directly.
 * Order mirrors the CSS filter chain in photoFilterCss().
 */
export function applyAdjustmentsToPixels(data: Uint8ClampedArray, a: PhotoFilterAdjustments): void {
  const hueRad = (a.hueRotate * Math.PI) / 180;
  const cosH = Math.cos(hueRad);
  const sinH = Math.sin(hueRad);
  for (let i = 0; i < data.length; i += 4) {
    let r = data[i] ?? 0;
    let g = data[i + 1] ?? 0;
    let b = data[i + 2] ?? 0;

    // brightness + contrast
    r = ((r * a.brightness) / 255 - 0.5) * a.contrast * 255 + 127.5;
    g = ((g * a.brightness) / 255 - 0.5) * a.contrast * 255 + 127.5;
    b = ((b * a.brightness) / 255 - 0.5) * a.contrast * 255 + 127.5;

    // saturate
    if (a.saturate !== 1) {
      const s = a.saturate;
      const nr = (0.213 + 0.787 * s) * r + (0.715 - 0.715 * s) * g + (0.072 - 0.072 * s) * b;
      const ng = (0.213 - 0.213 * s) * r + (0.715 + 0.285 * s) * g + (0.072 - 0.072 * s) * b;
      const nb = (0.213 - 0.213 * s) * r + (0.715 - 0.715 * s) * g + (0.072 + 0.928 * s) * b;
      r = nr;
      g = ng;
      b = nb;
    }

    // grayscale (interpolated toward luminance)
    if (a.grayscale > 0) {
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      r += (lum - r) * a.grayscale;
      g += (lum - g) * a.grayscale;
      b += (lum - b) * a.grayscale;
    }

    // sepia (interpolated)
    if (a.sepia > 0) {
      const sr = 0.393 * r + 0.769 * g + 0.189 * b;
      const sg = 0.349 * r + 0.686 * g + 0.168 * b;
      const sb = 0.272 * r + 0.534 * g + 0.131 * b;
      r += (sr - r) * a.sepia;
      g += (sg - g) * a.sepia;
      b += (sb - b) * a.sepia;
    }

    // hue-rotate
    if (a.hueRotate !== 0) {
      const nr =
        (0.213 + cosH * 0.787 - sinH * 0.213) * r +
        (0.715 - cosH * 0.715 - sinH * 0.715) * g +
        (0.072 - cosH * 0.072 + sinH * 0.928) * b;
      const ng =
        (0.213 - cosH * 0.213 + sinH * 0.143) * r +
        (0.715 + cosH * 0.285 + sinH * 0.14) * g +
        (0.072 - cosH * 0.072 - sinH * 0.283) * b;
      const nb =
        (0.213 - cosH * 0.213 - sinH * 0.787) * r +
        (0.715 - cosH * 0.715 + sinH * 0.715) * g +
        (0.072 + cosH * 0.928 + sinH * 0.072) * b;
      r = nr;
      g = ng;
      b = nb;
    }

    data[i] = clamp255(r);
    data[i + 1] = clamp255(g);
    data[i + 2] = clamp255(b);
  }
}

function canvasFilterSupported(ctx: CanvasRenderingContext2D): boolean {
  // Unsupported browsers silently ignore the assignment (stays "none").
  ctx.filter = "brightness(1.01)";
  const supported = ctx.filter !== "none" && ctx.filter !== "";
  ctx.filter = "none";
  return supported;
}

/**
 * Draw `drawBase` onto a canvas of width×height with the filter baked in
 * (adjustments + tint wash + beauty glow) and return the canvas.
 * `drawBase` must paint the full frame; it may be called twice (glow pass).
 */
export function renderFilteredCanvas(
  width: number,
  height: number,
  filter: PhotoFilter,
  drawBase: (ctx: CanvasRenderingContext2D) => void,
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Photo filters are unavailable in this browser");

  const css = photoFilterCss(filter);
  const useCssFilter = css !== "none" && canvasFilterSupported(ctx);
  if (useCssFilter) ctx.filter = css;
  drawBase(ctx);
  ctx.filter = "none";

  if (css !== "none" && !useCssFilter) {
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    applyAdjustmentsToPixels(imageData.data, filter.adjustments);
    ctx.putImageData(imageData, 0, 0);
  }

  if (filter.glow) {
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.globalAlpha = 0.35;
    if (canvasFilterSupported(ctx)) {
      ctx.filter = `blur(${Math.max(4, Math.round(canvas.width / 60))}px) brightness(1.15)`;
    }
    drawBase(ctx);
    ctx.restore();
  }

  if (filter.tint) {
    ctx.save();
    ctx.globalCompositeOperation = "soft-light";
    ctx.globalAlpha = filter.tint.alpha;
    ctx.fillStyle = filter.tint.color;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
  }

  return canvas;
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Could not apply filter to photo"))),
      type,
      quality,
    ),
  );
}

/**
 * Bake a filter into an image File and return a new File (same dimensions).
 * PNG stays PNG (keeps transparency); everything else becomes JPEG.
 * "normal" returns the original file untouched.
 */
export async function applyPhotoFilterToFile(file: File, filterId: PhotoFilterId): Promise<File> {
  const filter = getPhotoFilter(filterId);
  if (filter.id === "normal") return file;

  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not load photo"));
      el.src = url;
    });
    const canvas = renderFilteredCanvas(img.naturalWidth, img.naturalHeight, filter, (ctx) =>
      ctx.drawImage(img, 0, 0),
    );
    const isPng = file.type === "image/png";
    const type = isPng ? "image/png" : "image/jpeg";
    const blob = await canvasToBlob(canvas, type, isPng ? undefined : 0.92);
    const baseName = file.name.replace(/\.[^.]+$/, "") || "photo";
    return new File([blob], `${baseName}-${filter.id}.${isPng ? "png" : "jpg"}`, { type });
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Inline style + tint overlay props to preview a filter on a main image. */
export function photoFilterPreview(filter: PhotoFilter): {
  imgStyle: { filter: string };
  tintStyle: { backgroundColor: string; opacity: number } | null;
} {
  return {
    imgStyle: { filter: photoFilterCss(filter) },
    tintStyle: filter.tint
      ? { backgroundColor: filter.tint.color, opacity: filter.tint.alpha }
      : null,
  };
}
