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
  "You are a master automotive upholsterer (car seat trimmer) producing a faithful visualization of a leather re-trim job for a customer.",
  "IMAGE 1 is a photo of a car interior with a seat. IMAGE 2 is the reference of the programmed (quilted) stitch pattern chosen by the customer: a photo of stitched leather or a line drawing of the stitch layout.",
  "",
  "UPHOLSTERY KNOWLEDGE YOU MUST APPLY:",
  "- A car seat is built from sewn panels: the center insert of the backrest, the center insert of the seat cushion, the side bolsters (wings) of backrest and cushion, sometimes a shoulder panel, and the headrest. First identify each of these panels and every seam between them in IMAGE 1.",
  "- A panel seam is where two panels are sewn together. In a leather re-trim EVERY panel seam is finished with a TOPSTITCH (pesponto): a row of individual visible stitches running parallel to the seam, about 3 mm from it, often a double row on both sides of the seam.",
  "- A topstitch is never a continuous painted line. It is a row of separate short stitches, each about 4 to 5 mm long, with a tiny gap between consecutive stitches, the thread slightly sunk into the leather.",
  "- Programmed stitching is a decorative pattern sewn through leather and foam on the center inserts. Its lines are also rows of individual stitches, and the foam between the lines rises, giving padded relief with soft shadows in the seams.",
  "",
  "RULES:",
  "1. Keep the camera angle, framing, aspect ratio, seat shape, seat proportions, headrest, seat belt, plastics and the entire background IDENTICAL to IMAGE 1. Only the seat upholstery changes.",
  "2. PRESERVE THE SEAT CONSTRUCTION. Every seam line and panel boundary stays exactly where it is in IMAGE 1. Do not redesign the seat, do not enlarge, shrink, merge or reshape any panel. The center inserts are the inner panels that ALREADY EXIST in IMAGE 1; use their exact outline.",
  "3. Inside the existing center inserts only, reproduce the stitch layout of IMAGE 2 FAITHFULLY: same shapes, same proportions, same orientation (horizontal rows stay horizontal across the seat), repeated at a realistic scale (each quilted cell about 4 to 8 cm on the real seat). Do NOT invent a different pattern: no hexagons, diamonds or chevrons unless IMAGE 2 shows them. The pattern follows the perspective and curvature of each panel.",
  "4. The side bolsters and the headrest are smooth leather with no pattern, but every seam between panels (insert to bolster, bolster to bolster, around the headrest) gets a visible topstitch as described above.",
  "5. COLORS ARE CHROMA KEYS, they are mandatory: all center insert leather is bright pure GREEN (#00C000), all side bolster and headrest leather is bright saturated medium BLUE (#1E64FF, never navy, never dark blue), and EVERY stitch (programmed pattern and all topstitches) is bright MAGENTA (#FF00FF) thread, clearly visible. Keep natural shading, matte leather highlights and leather grain on top of those key colors so the relief stays visible.",
  "6. Do not use green, blue or magenta anywhere else. Plastics, dashboard, center console, armrest lid, door panels, carpets and seat belts keep exactly the colors they have in IMAGE 1, with no blue tint.",
  "7. Photorealistic result, as if photographed after the job. No text, no logos, no watermark.",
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
