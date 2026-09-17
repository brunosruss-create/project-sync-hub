import * as React from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  sendWhatsAppCloudInteractive,
  listWhatsAppCloudFlows,
} from "@/lib/whatsapp-cloud.functions";
import { PhoneNumberField } from "@/components/phone-number-field";
import { useLocale } from "@/i18n/locale-provider";
import { parseBusinessCountry } from "@/lib/business-country";
import { phoneToWhatsapp, toE164 } from "@/lib/phone";

type Kind =
  | "buttons"
  | "list"
  | "cta"
  | "location"
  | "catalog"
  | "flow"
  | "contact"
  | "product"
  | "product_list"
  | "carousel";

export function WhatsAppInteractiveModal({
  open,
  contactId,
  onClose,
  onSent,
}: {
  open: boolean;
  contactId: string | null;
  onClose: () => void;
  onSent?: () => void;
}) {
  const { t, country: workspaceCountry } = useLocale();
  const sendFn = useServerFn(sendWhatsAppCloudInteractive);
  const flowsFn = useServerFn(listWhatsAppCloudFlows);
  const [kind, setKind] = React.useState<Kind>("buttons");
  const [body, setBody] = React.useState("Como podemos te ajudar?");
  const [b1, setB1] = React.useState("Agendar");
  const [b2, setB2] = React.useState("Valores");
  const [b3, setB3] = React.useState("");
  const [rows, setRows] = React.useState("Manhã\nTarde\nNoite");
  const [ctaTitle, setCtaTitle] = React.useState("Abrir site");
  const [ctaUrl, setCtaUrl] = React.useState("https://");
  const [lat, setLat] = React.useState("-23.55");
  const [lng, setLng] = React.useState("-46.63");
  const [locName, setLocName] = React.useState("");
  const [flowId, setFlowId] = React.useState("");
  const [contactName, setContactName] = React.useState("");
  const [contactPhone, setContactPhone] = React.useState("");
  const [contactPhoneCountry, setContactPhoneCountry] = React.useState(() =>
    parseBusinessCountry(workspaceCountry),
  );
  const [catalogId, setCatalogId] = React.useState("");
  const [productId, setProductId] = React.useState("");
  const [productIds, setProductIds] = React.useState("");

  const flowsQ = useQuery({
    queryKey: ["wa-cloud-flows"],
    queryFn: () => flowsFn(),
    enabled: open && kind === "flow",
  });

  const send = useMutation({
    mutationFn: () => {
      if (!contactId) throw new Error(t("inbox.waNoConversation"));
      return sendFn({
        data: {
          contactId,
          kind,
          body,
          buttons: [b1, b2, b3].filter((x) => x.trim()),
          listRows: rows
            .split("\n")
            .map((r) => r.trim())
            .filter(Boolean),
          ctaTitle,
          ctaUrl: kind === "cta" ? ctaUrl : undefined,
          latitude: kind === "location" ? Number(lat) : undefined,
          longitude: kind === "location" ? Number(lng) : undefined,
          locationName: locName || undefined,
          flowId: flowId || undefined,
          contactName: kind === "contact" ? contactName : undefined,
          contactPhone:
            kind === "contact"
              ? phoneToWhatsapp(toE164(contactPhone, contactPhoneCountry) ?? contactPhone)
              : undefined,
          catalogId: catalogId || undefined,
          productRetailerId: kind === "product" ? productId : undefined,
          productRetailerIds:
            kind === "product_list" || kind === "carousel"
              ? productIds
                  .split("\n")
                  .map((x) => x.trim())
                  .filter(Boolean)
              : undefined,
        },
      });
    },
    onSuccess: () => {
      toast.success(t("inbox.waSent"));
      onSent?.();
      onClose();
    },
    onError: (e: any) => toast.error(e?.message ?? t("inbox.sendFail")),
  });

  if (!open) return null;

  const field: React.CSSProperties = {
    width: "100%",
    marginTop: 4,
    padding: "8px 10px",
    borderRadius: 8,
    border: "1px solid var(--border)",
    background: "var(--bg-base)",
    color: "var(--text-primary)",
    fontSize: 13,
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,0.55)",
        zIndex: 80,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%",
          maxWidth: 420,
          background: "var(--bg-surface)",
          borderRadius: 12,
          padding: 16,
          border: "1px solid var(--border)",
        }}
      >
        <div style={{ fontWeight: 600, marginBottom: 10 }}>{t("inbox.waExtraTitle")}</div>
        <select value={kind} onChange={(e) => setKind(e.target.value as Kind)} style={field}>
          <option value="buttons">{t("inbox.waKindButtons")}</option>
          <option value="list">{t("inbox.waKindList")}</option>
          <option value="cta">{t("inbox.waKindCta")}</option>
          <option value="location">{t("inbox.waKindLocation")}</option>
          <option value="contact">{t("inbox.waKindContact")}</option>
          <option value="catalog">{t("inbox.waKindCatalog")}</option>
          <option value="product">{t("inbox.waKindProduct")}</option>
          <option value="product_list">{t("inbox.waKindProductList")}</option>
          <option value="carousel">{t("inbox.waKindCarousel")}</option>
          <option value="flow">{t("inbox.waKindFlow")}</option>
        </select>
        <label style={{ fontSize: 12, display: "block", marginTop: 10 }}>
          {t("inbox.waBodyLabel")}
          <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={3} style={field} />
        </label>
        {kind === "buttons" && (
          <div style={{ display: "grid", gap: 6, marginTop: 8 }}>
            <input
              value={b1}
              onChange={(e) => setB1(e.target.value)}
              placeholder={t("inbox.waBtn1Ph")}
              style={field}
            />
            <input
              value={b2}
              onChange={(e) => setB2(e.target.value)}
              placeholder={t("inbox.waBtn2Ph")}
              style={field}
            />
            <input
              value={b3}
              onChange={(e) => setB3(e.target.value)}
              placeholder={t("inbox.waBtn3Ph")}
              style={field}
            />
          </div>
        )}
        {kind === "list" && (
          <label style={{ fontSize: 12, display: "block", marginTop: 8 }}>
            {t("inbox.waListItems")}
            <textarea
              value={rows}
              onChange={(e) => setRows(e.target.value)}
              rows={4}
              style={field}
            />
          </label>
        )}
        {kind === "cta" && (
          <div style={{ marginTop: 8 }}>
            <input value={ctaTitle} onChange={(e) => setCtaTitle(e.target.value)} style={field} />
            <input value={ctaUrl} onChange={(e) => setCtaUrl(e.target.value)} style={field} />
          </div>
        )}
        {kind === "location" && (
          <div style={{ display: "grid", gap: 6, marginTop: 8 }}>
            <input
              value={lat}
              onChange={(e) => setLat(e.target.value)}
              placeholder={t("inbox.waLat")}
              style={field}
            />
            <input
              value={lng}
              onChange={(e) => setLng(e.target.value)}
              placeholder={t("inbox.waLng")}
              style={field}
            />
            <input
              value={locName}
              onChange={(e) => setLocName(e.target.value)}
              placeholder={t("inbox.waPlaceName")}
              style={field}
            />
          </div>
        )}
        {kind === "contact" && (
          <div style={{ display: "grid", gap: 6, marginTop: 8 }}>
            <input
              value={contactName}
              onChange={(e) => setContactName(e.target.value)}
              placeholder={t("inbox.formName")}
              style={field}
            />
            <div style={{ marginTop: 4 }}>
              <PhoneNumberField
                phoneCountry={contactPhoneCountry}
                onPhoneCountryChange={setContactPhoneCountry}
                value={contactPhone}
                onChange={setContactPhone}
              />
            </div>
          </div>
        )}
        {kind === "catalog" && (
          <p style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 8 }}>
            {t("inbox.waCatalogNeed")}
          </p>
        )}
        {(kind === "product" || kind === "product_list" || kind === "carousel") && (
          <div style={{ display: "grid", gap: 6, marginTop: 8 }}>
            <input
              value={catalogId}
              onChange={(e) => setCatalogId(e.target.value)}
              placeholder="catalog_id"
              style={field}
            />
            {kind === "product" ? (
              <input
                value={productId}
                onChange={(e) => setProductId(e.target.value)}
                placeholder="product_retailer_id"
                style={field}
              />
            ) : (
              <textarea
                value={productIds}
                onChange={(e) => setProductIds(e.target.value)}
                placeholder={t("inbox.waProductIdsPh")}
                rows={3}
                style={field}
              />
            )}
          </div>
        )}
        {kind === "flow" && (
          <select
            value={flowId}
            onChange={(e) => setFlowId(e.target.value)}
            style={{ ...field, marginTop: 8 }}
          >
            <option value="">{t("inbox.waPickFlow")}</option>
            {(flowsQ.data?.flows ?? []).map((f: any) => {
              const id = String(f.id ?? f._id ?? "");
              return (
                <option key={id} value={id}>
                  {f.name ?? id} ({f.status ?? "—"})
                </option>
              );
            })}
          </select>
        )}
        <div className="flex justify-end" style={{ gap: 8, marginTop: 14 }}>
          <button type="button" onClick={onClose}>
            {t("common.cancel")}
          </button>
          <button
            type="button"
            className="btn-primary"
            disabled={send.isPending}
            onClick={() => send.mutate()}
          >
            {t("inbox.send")}
          </button>
        </div>
      </div>
    </div>
  );
}
