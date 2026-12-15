import { describe, expect, it, vi } from "vitest";
import { sendAttachmentAfterUpload } from "../lib/chat-media";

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

    await expect(sendAttachmentAfterUpload({ upload, send, onSent })).rejects.toThrow("Upload failed");
    expect(send).not.toHaveBeenCalled();
    expect(onSent).not.toHaveBeenCalled();
  });
});