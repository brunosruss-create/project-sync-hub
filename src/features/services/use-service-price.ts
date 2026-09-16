import * as React from "react";
import { useLocale } from "@/i18n/locale-provider";
import { isFreeConsultation, type ServiceKind } from "@/features/services/data";
import { serviceCurrencySymbol, serviceMoneyInputValue } from "@/lib/service-currency";

/**
 * Preço de serviço na moeda do workspace. Antes cada tela chamava
 * `formatCurrencyBRL` e o lojista de fora do Brasil via R$ no próprio catálogo.
 */
export function useServicePrice() {
  const { formatMoney, serviceCurrency, locale, t } = useLocale();

  const format = React.useCallback(
    (minorUnits: number, kind: ServiceKind = "service") =>
      isFreeConsultation(minorUnits, kind) ? t("services.free") : formatMoney(minorUnits),
    [formatMoney, t],
  );

  /** Só o símbolo, para o prefixo do campo de preço. */
  const symbol = React.useMemo(
    () => serviceCurrencySymbol(serviceCurrency, locale),
    [serviceCurrency, locale],
  );

  /** Menor unidade → texto do campo (respeita moeda sem centavo, como o CLP). */
  const toInput = React.useCallback(
    (minorUnits: number) => serviceMoneyInputValue(minorUnits, serviceCurrency, locale),
    [serviceCurrency, locale],
  );

  return { format, symbol, toInput, currency: serviceCurrency };
}
