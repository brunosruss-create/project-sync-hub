import * as React from "react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/i18n/locale-provider";

type Props = {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  title?: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
};

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel,
  cancelLabel,
  destructive = true,
}: Props) {
  const { t } = useLocale();
  const resolvedTitle = title ?? t("common.areYouSure");
  const resolvedDescription = description ?? t("common.cannotUndo");
  const resolvedConfirm = confirmLabel ?? t("common.confirm");
  const resolvedCancel = cancelLabel ?? t("common.cancel");
  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={resolvedTitle}
      description={resolvedDescription}
      size="sm"
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose}>
            {resolvedCancel}
          </Button>
          <Button
            type="button"
            variant={destructive ? "destructive" : "default"}
            onClick={() => {
              void onConfirm();
              onClose();
            }}
          >
            {resolvedConfirm}
          </Button>
        </>
      }
    />
  );
}
