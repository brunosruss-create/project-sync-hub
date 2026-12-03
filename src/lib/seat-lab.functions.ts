import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { loadGeminiCredentials } from "@/lib/ai-credentials.server";
import { withGeminiSlot } from "@/lib/gemini-slot";
import { loadSalesActor } from "@/lib/sales.server";

/**
 * Laboratório do simulador de bancos (tela de TESTE, só gestor de tapeçaria).
 *
 * A IA de imagem recebe a foto do banco e uma referência de costura e devolve
 * o banco com a costura em CORES-CHAVE (verde = centro, azul = abas, magenta =
 * linha). A cor final nunca vem da IA: o navegador troca as cores-chave pelas
 * cores da cartela. Nada é gravado — a imagem volta em base64 para a tela.
 */

const SEGMENT_SLUG = "tapecaria_automotiva";
const API = "https://generativelanguage.googleapis.com/v1beta";

async function requireLabAccess(userId: string) {
  const actor = await loadSalesActor(userId);
  if (!actor.isManager) throw new Error("Apenas o gestor pode usar o laboratório.");
  const { data: prof } = await actor.db
    .from("profiles")
    .select("segment_id")
    .eq("id", actor.ownerId)
    .maybeSingle();
  const segId = (prof as { segment_id?: string | null } | null)?.segment_id;
  if (!segId) throw new Error("Laboratório disponível só para tapeçaria automotiva.");
  const { data: seg } = await actor.db
    .from("ai_segments")
    .select("slug")
    .eq("id", segId)
    .maybeSingle();
  if ((seg as { slug?: string } | null)?.slug !== SEGMENT_SLUG) {
    throw new Error("Laboratório disponível só para tapeçaria automotiva.");
  }
  return actor;
}

/** Modelos de imagem que a chave do Gemini enxerga (para não chutar o nome). */
export const listSeatLabModels = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ models: string[] }> => {
    await requireLabAccess(context.userId);
    const { apiKey } = await loadGeminiCredentials();
    const res = await fetch(`${API}/models?pageSize=200`, {
      headers: { "x-goog-api-key": apiKey },
    });
    if (!res.ok) throw new Error(`Gemini respondeu ${res.status} ao listar modelos.`);
    const json = (await res.json()) as {
      models?: { name?: string; supportedGenerationMethods?: string[] }[];
    };
    const models = (json.models ?? [])
      .filter(
        (m) =>
          typeof m.name === "string" &&
          m.name.includes("image") &&
          (m.supportedGenerationMethods ?? []).includes("generateContent"),
      )
      .map((m) => String(m.name).replace(/^models\//, ""))
      .sort();
    return { models };
  });

const ImageInput = z.object({
  mime: z.enum(["image/jpeg", "image/png", "image/webp"]),
  // base64 já reduzido no navegador (limite do corpo da função na Vercel)
  data: z.string().min(100).max(1_800_000),
});

export const SEAT_LAB_PROMPT = [
  "You are editing a product photo for an automotive upholstery shop.",
  "IMAGE 1 is a photo of a car seat. IMAGE 2 is a reference of a quilted stitch pattern (a photo of stitched leather or a line drawing of the stitch layout).",
  "Re-upholster the seat in IMAGE 1 following these rules exactly:",
  "1. Keep the camera angle, framing, aspect ratio, seat shape, seat proportions, headrest, seat belt, plastics and the entire background IDENTICAL to IMAGE 1. Only the seat upholstery changes.",
  "2. PRESERVE THE SEAT CONSTRUCTION. Every seam line, panel boundary and piping of the seat stays exactly where it is in IMAGE 1. Do not redesign the seat, do not enlarge, shrink, merge or reshape any panel. The center insert panels are the inner panels that ALREADY EXIST in IMAGE 1 on the backrest and on the seat cushion; use their exact outline.",
  "2b. Inside those existing center insert panels only, reproduce the stitch layout of IMAGE 2 FAITHFULLY: the same shapes, the same proportions and the same orientation (horizontal rows stay horizontal across the seat), repeated as a tile at a realistic scale (each quilted cell about 4 to 8 cm on the real seat). Do NOT invent a different pattern: no hexagons, diamonds or chevrons unless IMAGE 2 shows them. The pattern follows the perspective and the curvature of each panel, with realistic padded relief: raised foam between seams, soft shadows inside the seams.",
  "3. The side bolsters and the headrest are smooth leather, with no pattern.",
  "4. COLORS ARE CHROMA KEYS, they are mandatory: all center insert leather is bright pure GREEN (#00C000), all side bolster and headrest leather is bright saturated medium BLUE (#1E64FF, never navy, never dark blue), and every stitching thread is thick bright MAGENTA (#FF00FF), clearly visible. Keep natural shading, highlights and leather grain on top of those key colors so the relief stays visible.",
  "5. Do not use green, blue or magenta anywhere else. Plastics, dashboard, center console, door panels, carpets and seat belts keep exactly the colors they have in IMAGE 1, with no blue tint.",
  "6. Photorealistic result. No text, no logos, no watermark.",
].join("\n");

export const generateSeatLabPreview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        model: z.string().regex(/^[a-z0-9.-]{3,80}$/),
        seat: ImageInput,
        reference: ImageInput,
        extra: z.string().max(400).default(""),
      })
      .parse(input),
  )
  .handler(async ({ context, data }): Promise<{ mime: string; data: string; model: string }> => {
    await requireLabAccess(context.userId);
    const { apiKey } = await loadGeminiCredentials();
    const prompt = data.extra.trim()
      ? `${SEAT_LAB_PROMPT}\nExtra instruction from the shop: ${data.extra.trim()}`
      : SEAT_LAB_PROMPT;
    const res = await withGeminiSlot(() =>
      fetch(`${API}/models/${data.model}:generateContent`, {
        method: "POST",
        headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [
                { text: prompt },
                { inlineData: { mimeType: data.seat.mime, data: data.seat.data } },
                { inlineData: { mimeType: data.reference.mime, data: data.reference.data } },
              ],
            },
          ],
          generationConfig: { responseModalities: ["IMAGE", "TEXT"] },
        }),
      }),
    );
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`Gemini respondeu ${res.status}: ${text.slice(0, 300)}`);
    }
    const json = (await res.json()) as {
      candidates?: {
        content?: { parts?: { inlineData?: { mimeType?: string; data?: string } }[] };
      }[];
    };
    const part = (json.candidates?.[0]?.content?.parts ?? []).find((p) => p.inlineData?.data);
    if (!part?.inlineData?.data) throw new Error("A IA não devolveu imagem. Tente de novo.");
    return {
      mime: part.inlineData.mimeType ?? "image/png",
      data: part.inlineData.data,
      model: data.model,
    };
  });
