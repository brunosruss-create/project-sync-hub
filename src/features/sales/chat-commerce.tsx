import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { FileText, Receipt } from "lucide-react";
import { useLocale } from "@/i18n/locale-provider";
import { getQuote, type QuoteDetail } from "@/lib/quotes.functions";
import { NewSaleModal } from "./new-sale-modal";
import { QuoteModal, type PresetContact, type PresetItem } from "./quote-modal";
import { SendQuoteModal } from "./quote-actions";
import { errorText, useSalesSettings } from "./sale-ui";

/**
 * Botões "Orçamento" e "Venda" da aba Serviços da conversa. Abrem com o
 * cliente da conversa e os serviços marcados. Só aparecem com o módulo de
 * vendas ligado.
 */
export function ChatCommerceActions({
  contact,
  selected,
}: {
  contact: PresetContact;
  selected: PresetItem[];
}) {
  const { t } = useLocale();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const settings = useSalesSettings();
  const getQuoteFn = useServerFn(getQuote);

  // Congela contato e itens no clique: os modais resetam quando estes mudam.
  const [frozen, setFrozen] = React.useState<{
    contact: PresetContact;
    items: PresetItem[];
  } | null>(null);
  const [quoteOpen, setQuoteOpen] = React.useState(false);
  const [saleOpen, setSaleOpen] = React.useState(false);
  const [sendDetail, setSendDetail] = React.useState<QuoteDetail | null>(null);

  if (!settings.data?.enabled) return null;

  const open = (kind: "quote" | "sale") => {
    setFrozen({ contact: { ...contact }, items: selected.map((i) => ({ ...i })) });
    if (kind === "quote") setQuoteOpen(true);
    else setSaleOpen(true);
  };

  const btn: React.CSSProperties = {
    gap: 6,
    height: 34,
    padding: "0 12px",
    borderRadius: "var(--radius-pill)",
    border: "1px solid var(--border-strong)",
    background: "var(--bg-surface)",
    color: "var(--text-primary)",
    fontSize: 13,
    fontWeight: 600,
    cursor: "pointer",
  };

  return (
    <>
      <button
        type="button"
        className="inline-flex items-center"
        style={btn}
        onClick={() => open("quote")}
      >
        <FileText size={14} /> {t("sales.chat.quote")}
      </button>
      <button
        type="button"
        className="inline-flex items-center"
        style={btn}
        onClick={() => open("sale")}
      >
        <Receipt size={14} /> {t("sales.chat.sale")}
      </button>

      {frozen && (
        <QuoteModal
          open={quoteOpen}
          onOpenChange={setQuoteOpen}
          settings={settings.data}
          presetContact={frozen.contact}
          presetItems={frozen.items}
          onSaved={async (res) => {
            setQuoteOpen(false);
            void qc.invalidateQueries({ queryKey: ["quotes"] });
            if (!res.send) {
              toast(t("sales.chat.quoteSavedDraft"), {
                action: {
                  label: t("sales.chat.open"),
                  onClick: () =>
                    void navigate({ to: "/sales/quotes/$quoteId", params: { quoteId: res.id } }),
                },
              });
              return;
            }
            try {
              setSendDetail(await getQuoteFn({ data: { id: res.id } }));
            } catch (e) {
              toast.error(errorText(e, t("common.loadError")));
            }
          }}
        />
      )}
      {frozen && (
        <NewSaleModal
          open={saleOpen}
          onOpenChange={setSaleOpen}
          settings={settings.data}
          presetContact={frozen.contact}
          presetItems={frozen.items}
          onCreated={(sale) => {
            setSaleOpen(false);
            void qc.invalidateQueries({ queryKey: ["sales"] });
            void navigate({ to: "/sales/$saleId", params: { saleId: sale.id } });
          }}
        />
      )}
      {sendDetail && (
        <SendQuoteModal
          open={!!sendDetail}
          onOpenChange={(o) => !o && setSendDetail(null)}
          detail={sendDetail}
          onSent={() => {
            setSendDetail(null);
            void qc.invalidateQueries({ queryKey: ["quotes"] });
          }}
        />
      )}
    </>
  );
}
