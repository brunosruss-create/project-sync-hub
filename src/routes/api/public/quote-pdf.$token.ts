import { createFileRoute } from "@tanstack/react-router";

/**
 * PDF do orçamento pelo token do link público. Existe para o WhatsApp do QR
 * (Evolution) buscar o arquivo e anexar na conversa, e para o botão "Baixar
 * PDF" da página /o/$token. Sem token válido = 404, sem dizer por quê.
 */
export const Route = createFileRoute("/api/public/quote-pdf/$token")({
  server: {
    handlers: {
      GET: async ({ params }: { params: { token?: string } }) => {
        const { publicQuotePdf } = await import("@/lib/quotes.functions");
        const token = String(params.token ?? "").replace(/\.pdf$/i, "");
        try {
          const pdf = await publicQuotePdf(token);
          if (!pdf) return new Response("Not found", { status: 404 });
          return new Response(Buffer.from(pdf.bytes), {
            status: 200,
            headers: {
              "Content-Type": "application/pdf",
              "Content-Disposition": `inline; filename="${pdf.fileName}"`,
              "Cache-Control": "private, no-store",
              "X-Robots-Tag": "noindex",
            },
          });
        } catch (e) {
          console.error("[quote-pdf]", (e as Error)?.message ?? e);
          return new Response("Error", { status: 500 });
        }
      },
    },
  },
});
