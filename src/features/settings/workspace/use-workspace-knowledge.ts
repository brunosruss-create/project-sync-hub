import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { getWorkspaceProfile, updateWorkspaceProfile } from "@/lib/onboarding.functions";
import { useLocale } from "@/i18n/locale-provider";
import {
  MAX_BUSINESS_CUSTOM_FACTS,
  type CustomFact,
  type WorkspaceProfilePayload,
} from "./workspace-types";

export function useWorkspaceKnowledge() {
  const qc = useQueryClient();
  const getProfileFn = useServerFn(getWorkspaceProfile);
  const updateProfileFn = useServerFn(updateWorkspaceProfile);
  const { t } = useLocale();

  const profileQ = useQuery({
    queryKey: ["workspace-profile"],
    queryFn: () => getProfileFn(),
  });

  const [generalInfo, setGeneralInfo] = React.useState<Record<string, boolean>>({});
  const [segmentGeneralInfoDefaults, setSegmentGeneralInfoDefaults] = React.useState<string[]>([]);
  const [generalInfoIncludedOverride, setGeneralInfoIncludedOverride] = React.useState<
    string[] | null
  >(null);
  const [generalInfoNotes, setGeneralInfoNotes] = React.useState<Record<string, string>>({});
  const [customFacts, setCustomFacts] = React.useState<CustomFact[]>([]);
  const [newCustomFactLabel, setNewCustomFactLabel] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    const p = profileQ.data as WorkspaceProfilePayload | undefined;
    if (!p) return;
    setGeneralInfo(
      p.business_general_info && typeof p.business_general_info === "object"
        ? p.business_general_info
        : {},
    );
    setSegmentGeneralInfoDefaults(
      Array.isArray(p.segment_general_info_defaults) ? p.segment_general_info_defaults : [],
    );
    setGeneralInfoIncludedOverride(
      Array.isArray(p.business_general_info_included) ? p.business_general_info_included : null,
    );
    setCustomFacts(
      Array.isArray(p.business_general_info_custom) ? p.business_general_info_custom : [],
    );
    setGeneralInfoNotes(
      p.business_general_info_notes && typeof p.business_general_info_notes === "object"
        ? p.business_general_info_notes
        : {},
    );
  }, [profileQ.data]);

  const generalInfoIncludedKeys = generalInfoIncludedOverride ?? segmentGeneralInfoDefaults;
  const visibleGeneralInfoKeys = React.useMemo(
    () => Array.from(new Set([...generalInfoIncludedKeys, ...Object.keys(generalInfo)])),
    [generalInfoIncludedKeys, generalInfo],
  );

  const handleAddGeneralInfoKey = (key: string) => {
    setGeneralInfoIncludedOverride([...visibleGeneralInfoKeys, key]);
  };

  const handleRemoveGeneralInfoKey = (key: string) => {
    setGeneralInfoIncludedOverride(generalInfoIncludedKeys.filter((k) => k !== key));
    setGeneralInfo((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setGeneralInfoNotes((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const handleChangeGeneralInfoValue = (key: string, v: boolean | null) => {
    setGeneralInfo((prev) => {
      const next = { ...prev };
      if (v === null) delete next[key];
      else next[key] = v;
      return next;
    });
  };

  const handleChangeGeneralInfoNote = (key: string, note: string) => {
    setGeneralInfoNotes((prev) => {
      const next = { ...prev };
      if (!note) delete next[key];
      else next[key] = note;
      return next;
    });
  };

  const addCustomFact = () => {
    if (customFacts.length >= MAX_BUSINESS_CUSTOM_FACTS) {
      toast.error(t("settingsKnowledge.customFactsLimit"));
      return;
    }
    const label = newCustomFactLabel.trim();
    if (!label) return;
    setCustomFacts((prev) => [...prev, { id: crypto.randomUUID(), label, value: null }]);
    setNewCustomFactLabel("");
  };

  const removeCustomFact = (id: string) => {
    setCustomFacts((prev) => prev.filter((f) => f.id !== id));
  };

  const changeCustomFactValue = (id: string, v: boolean | null) => {
    setCustomFacts((prev) => prev.map((f) => (f.id === id ? { ...f, value: v } : f)));
  };

  const changeCustomFactNote = (id: string, note: string) => {
    setCustomFacts((prev) => prev.map((f) => (f.id === id ? { ...f, note } : f)));
  };

  const handleSave = async () => {
    const p = profileQ.data as WorkspaceProfilePayload | undefined;
    const businessName = p?.business_name?.trim();
    const segmentId = p?.segment_id;
    if (!businessName || !segmentId) {
      toast.error(t("settingsKnowledge.saveNeedsBusiness"));
      return;
    }
    if (customFacts.length > MAX_BUSINESS_CUSTOM_FACTS) {
      toast.error(t("settingsKnowledge.customFactsLimit"));
      return;
    }
    setSaving(true);
    try {
      await updateProfileFn({
        data: {
          business_name: businessName,
          segment_id: segmentId,
          business_general_info: generalInfo,
          business_general_info_included: generalInfoIncludedOverride,
          business_general_info_notes: generalInfoNotes,
          business_general_info_custom: customFacts,
        },
      });
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["workspace-profile"] }),
        qc.invalidateQueries({ queryKey: ["workspace-ai-config"] }),
      ]);
      toast.success(t("settingsKnowledge.saved"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("common.saveError"));
    } finally {
      setSaving(false);
    }
  };

  return {
    t,
    profileQ,
    saving,
    handleSave,
    visibleGeneralInfoKeys,
    generalInfo,
    generalInfoNotes,
    handleChangeGeneralInfoValue,
    handleChangeGeneralInfoNote,
    handleRemoveGeneralInfoKey,
    handleAddGeneralInfoKey,
    customFacts,
    customFactsMax: MAX_BUSINESS_CUSTOM_FACTS,
    customFactsAtLimit: customFacts.length >= MAX_BUSINESS_CUSTOM_FACTS,
    newCustomFactLabel,
    setNewCustomFactLabel,
    addCustomFact,
    removeCustomFact,
    changeCustomFactValue,
    changeCustomFactNote,
  };
}
