import { describe, expect, it } from "vitest";
import {
  PHOTO_FILTERS,
  applyAdjustmentsToPixels,
  getPhotoFilter,
  photoFilterCss,
} from "@/lib/photo-filters";

function pixel(r: number, g: number, b: number) {
  return new Uint8ClampedArray([r, g, b, 255]);
}

describe("photo filters", () => {
  it("offers the Snapchat-style set with unique ids, Normal first", () => {
    const ids = PHOTO_FILTERS.map((f) => f.id);
    expect(ids[0]).toBe("normal");
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ["vivid", "mono", "warm", "cool", "vintage", "beauty"]) {
      expect(ids).toContain(id);
    }
  });

  it("unknown id falls back to Normal", () => {
    expect(getPhotoFilter("nope").id).toBe("normal");
  });

  it("Normal previews as no CSS filter and leaves pixels untouched", () => {
    const normal = getPhotoFilter("normal");
    expect(photoFilterCss(normal)).toBe("none");
    const data = pixel(10, 120, 200);
    applyAdjustmentsToPixels(data, normal.adjustments);
    expect([...data]).toEqual([10, 120, 200, 255]);
  });

  it("Mono makes every channel equal (grayscale)", () => {
    const data = pixel(200, 40, 90);
    applyAdjustmentsToPixels(data, getPhotoFilter("mono").adjustments);
    expect(data[0]).toBe(data[1]);
    expect(data[1]).toBe(data[2]);
    expect(data[3]).toBe(255);
  });

  it("Vivid increases colour spread vs the original", () => {
    const data = pixel(160, 100, 100);
    applyAdjustmentsToPixels(data, getPhotoFilter("vivid").adjustments);
    expect((data[0] ?? 0) - (data[1] ?? 0)).toBeGreaterThan(60);
  });

  it("Beauty brightens and carries the glow flag; Warm/Cool carry tints", () => {
    const data = pixel(100, 100, 100);
    applyAdjustmentsToPixels(data, getPhotoFilter("beauty").adjustments);
    expect(data[0]).toBeGreaterThan(100);
    expect(getPhotoFilter("beauty").glow).toBe(true);
    expect(getPhotoFilter("warm").tint).toBeDefined();
    expect(getPhotoFilter("cool").tint).toBeDefined();
  });

  it("every non-Normal filter produces a CSS preview string", () => {
    for (const filter of PHOTO_FILTERS.slice(1)) {
      expect(photoFilterCss(filter)).not.toBe("none");
    }
  });
});
