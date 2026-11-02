/** Runs only on demand in the browser; original files never leave the device. */
export async function trimVideo(file: File, start: number, end: number, progress: (value: number) => void): Promise<File> {
  const [{ FFmpeg }, { fetchFile }, core, wasm] = await Promise.all([
    import("@ffmpeg/ffmpeg"), import("@ffmpeg/util"),
    import("@ffmpeg/core?url"), import("@ffmpeg/core/wasm?url"),
  ]);
  const engine = new FFmpeg();
  try {
    engine.on("progress", ({ progress: value }) => progress(Math.round(Math.min(1, Math.max(0, value)) * 100)));
    await engine.load({ coreURL: core.default, wasmURL: wasm.default });
    await engine.writeFile("input", await fetchFile(file));
    const result = await engine.exec(["-i", "input", "-ss", String(start), "-t", String(end - start), "-map", "0:v:0", "-map", "0:a?", "-c:v", "libx264", "-preset", "ultrafast", "-c:a", "aac", "-movflags", "+faststart", "output.mp4"]);
    if (result !== 0) throw new Error("This video could not be trimmed. Try a different video.");
    const bytes = await engine.readFile("output.mp4");
    if (typeof bytes === "string") throw new Error("Invalid video output");
    return new File([new Uint8Array(bytes)], `${file.name.replace(/\.[^.]+$/, "")}-trimmed.mp4`, { type: "video/mp4" });
  } finally { engine.terminate(); }
}