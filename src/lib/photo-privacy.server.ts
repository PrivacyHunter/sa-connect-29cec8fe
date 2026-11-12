import { createOpenAI } from "@ai-sdk/openai";
import { Output, streamText } from "ai";
import { z } from "zod";

const GATEWAY = "https://ai.gateway.lovable.dev/v1";
const MODEL = "openai/gpt-6-astra";

export const findingsSchema = z.object({
  summary: z.string(),
  findings: z.array(
    z.object({
      type: z.enum(["face", "name", "phone", "email", "address", "id_document", "card_or_bank", "license_plate", "location", "other"]),
      detail: z.string(),
      risk: z.enum(["low", "medium", "high"]),
    }),
  ),
});
export type PhotoFindings = z.infer<typeof findingsSchema>;

const INSTRUCTIONS =
  "You review a photo a member is about to post publicly on a social app. List every piece of visible personal information: " +
  "readable names, phone numbers, emails, home or street addresses, ID cards/passports, bank or payment cards, licence plates, " +
  "documents with personal data, screens showing private info, and clearly identifiable faces of people. " +
  "Describe where it is in a few words; never repeat full numbers (mask all but the last 2 digits). " +
  "If nothing personal is visible, return an empty findings list. Write the summary in one short plain sentence.";

export async function analyzePhoto(dataUrl: string, signal?: AbortSignal): Promise<PhotoFindings> {
  const apiKey = process.env["LOVABLE_API_KEY"];
  if (!apiKey) throw new Error("AI is not configured");
  let runId: string | undefined;
  const provider = createOpenAI({
    baseURL: GATEWAY,
    apiKey,
    headers: { "Lovable-API-Key": apiKey, "X-Lovable-AIG-SDK": "vercel-ai-sdk" },
    fetch: async (input, init) => {
      const headers = new Headers(init?.headers);
      if (runId) headers.set("X-Lovable-AIG-Run-ID", runId);
      const res = await fetch(input, { ...init, headers });
      runId ??= res.headers.get("X-Lovable-AIG-Run-ID") ?? undefined;
      if (!res.ok) {
        const body = await res.clone().text().catch(() => "");
        const err = new Error(gatewayMessage(res.status, body)) as Error & { status?: number };
        err.status = res.status;
        throw err;
      }
      return res;
    },
  });
  const result = streamText({
    model: provider.responses(MODEL),
    instructions: INSTRUCTIONS,
    messages: [{ role: "user", content: [{ type: "text", text: "Check this photo for personal information." }, { type: "file", mediaType: dataUrl.slice(5, dataUrl.indexOf(";")), data: new URL(dataUrl) }] }],
    output: Output.object({ schema: findingsSchema }),
    ...(signal ? { abortSignal: signal } : {}),
    providerOptions: {
      openai: { forceReasoning: true, reasoningEffort: "low", reasoningSummary: "auto", store: false, include: ["reasoning.encrypted_content"] },
    },
  });
  return await result.output;
}

function gatewayMessage(status: number, body: string): string {
  try {
    const parsed = JSON.parse(body) as { message?: string; error?: { message?: string } };
    const msg = parsed.message ?? parsed.error?.message;
    if (msg && (status === 402 || status === 403 || status === 429)) return msg;
  } catch { /* not json */ }
  if (status === 429) return "The photo checker is busy. Try again in a minute.";
  if (status === 402) return "AI credits have run out for this app.";
  return "The photo checker could not read this image.";
}
