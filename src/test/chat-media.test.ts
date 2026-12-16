import { describe, expect, it, vi } from "vitest";
import {
  clipboardMediaFiles,
  normalizeAttachmentFile,
  sendAttachmentAfterUpload,
} from "../lib/chat-media";

describe("sending chat attachments", () => {
  it("keeps the preview when the message cannot be sent", async () => {
    const upload = vi.fn().mockResolvedValue("user/photo.jpg");
    const send = vi.fn().mockResolvedValue(false);
    const onSent = vi.fn();

    const result = await sendAttachmentAfterUpload({ upload, send, onSent });

    expect(result).toBe(false);
    expect(send).toHaveBeenCalledWith("user/photo.jpg");
    expect(onSent).not.toHaveBeenCalled();
  });

  it("clears the preview only after the message is saved", async () => {
    const upload = vi.fn().mockResolvedValue("user/video.webm");
    const send = vi.fn().mockResolvedValue(true);
    const onSent = vi.fn();

    const result = await sendAttachmentAfterUpload({ upload, send, onSent });

    expect(result).toBe(true);
    expect(onSent).toHaveBeenCalledOnce();
  });

  it("does not clear the preview when upload fails", async () => {
    const upload = vi.fn().mockRejectedValue(new Error("Upload failed"));
    const send = vi.fn();
    const onSent = vi.fn();

    await expect(sendAttachmentAfterUpload({ upload, send, onSent })).rejects.toThrow(
      "Upload failed",
    );
    expect(send).not.toHaveBeenCalled();
    expect(onSent).not.toHaveBeenCalled();
  });
});
describe("pasting media into chat", () => {
  const item = (file: File | null) => ({
    kind: "file",
    type: file?.type ?? "",
    getAsFile: () => file,
  });

  it("collects every pasted photo and video, ignoring text items", () => {
    const photo = new File(["a"], "holiday.jpg", { type: "image/jpeg" });
    const clip = new File(["b"], "clip.mp4", { type: "video/mp4" });
    const data = {
      items: [
        item(photo),
        { kind: "string", type: "text/plain", getAsFile: () => null },
        item(clip),
      ],
      files: [photo, clip],
    } as unknown as DataTransfer;

    const files = clipboardMediaFiles(data, 123);
    expect(files.map((f) => f.name)).toEqual(["holiday.jpg", "clip.mp4"]);
  });

  it("renames generic clipboard captures so several pastes do not collide", () => {
    const data = {
      items: [
        item(new File(["a"], "image.png", { type: "image/png" })),
        item(new File(["b"], "image.png", { type: "image/png" })),
        item(new File(["c"], "", { type: "video/webm" })),
      ],
      files: [],
    } as unknown as DataTransfer;

    expect(clipboardMediaFiles(data, 99).map((f) => f.name)).toEqual([
      "pasted-photo-99-1.png",
      "pasted-photo-99-2.png",
      "pasted-video-99-3.webm",
    ]);
  });

  it("falls back to clipboard files and returns nothing for a text paste", () => {
    const photo = new File(["a"], "shot.png", { type: "image/png" });
    const withFiles = { items: [], files: [photo] } as unknown as DataTransfer;
    expect(clipboardMediaFiles(withFiles)).toEqual([photo]);

    const textOnly = {
      items: [{ kind: "string", type: "text/plain", getAsFile: () => null }],
      files: [],
    } as unknown as DataTransfer;
    expect(clipboardMediaFiles(textOnly)).toEqual([]);
    expect(clipboardMediaFiles(null)).toEqual([]);
  });

  it("gives extension-less camera/clipboard videos a playable extension", () => {
    expect(
      normalizeAttachmentFile(new File(["x"], "camera-1", { type: "video/webm;codecs=vp9" })).name,
    ).toBe("camera-1.webm");
    expect(
      normalizeAttachmentFile(new File(["x"], "clip.mov", { type: "video/quicktime" })).name,
    ).toBe("clip.mov");
    const photo = new File(["x"], "photo", { type: "image/jpeg" });
    expect(normalizeAttachmentFile(photo)).toBe(photo);
  });
});
