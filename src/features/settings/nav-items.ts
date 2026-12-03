import type * as React from "react";
import {
  User as UserIcon,
  Building2,
  Users,
  MessageSquare,
  Briefcase,
  Bot,
  Zap,
  CreditCard,
  LifeBuoy,
  BookOpen,
  Wallet,
} from "lucide-react";
import type { MessageKey } from "@/i18n";

/**
 * Itens do submenu de Configurações. Vive fora do SettingsLayout porque o
 * flyout do rail (app-sidebar) mostra a mesma lista — duas cópias divergiriam
 * no primeiro item novo.
 */
export type SettingsEntry =
  | { kind: "section"; labelKey: MessageKey }
  | { kind: "item"; labelKey: MessageKey; to: string; icon: React.ComponentType<{ size?: number }> };

export const SETTINGS_ITEMS: SettingsEntry[] = [
  { kind: "section", labelKey: "settingsNav.account" },
  { kind: "item", labelKey: "settingsNav.profile", to: "/settings/profile", icon: UserIcon },
  { kind: "item", labelKey: "settingsNav.workspace", to: "/settings/workspace", icon: Building2 },
  { kind: "item", labelKey: "settingsNav.knowledge", to: "/settings/knowledge", icon: BookOpen },
  { kind: "item", labelKey: "settingsNav.aiAgent", to: "/ai-agent", icon: Bot },
  { kind: "section", labelKey: "settingsNav.people" },
  { kind: "item", labelKey: "settingsNav.team", to: "/settings/team", icon: Users },
  { kind: "item", labelKey: "settingsNav.professionals", to: "/settings/professionals", icon: Briefcase },
  { kind: "item", labelKey: "settingsNav.sales", to: "/settings/sales", icon: Wallet },
  { kind: "section", labelKey: "settingsNav.texts" },
  { kind: "item", labelKey: "settingsNav.messages", to: "/settings/messages", icon: MessageSquare },
  { kind: "item", labelKey: "settingsNav.quickReplies", to: "/settings/quick-replies", icon: Zap },
  { kind: "item", labelKey: "settingsNav.plans", to: "/settings/plano", icon: CreditCard },
  { kind: "section", labelKey: "settingsNav.help" },
  { kind: "item", labelKey: "settingsNav.support", to: "/settings/suporte", icon: LifeBuoy },
];

/** A engrenagem do rail acende em qualquer uma destas rotas. */
export function isSettingsPath(path: string): boolean {
  return path.startsWith("/settings") || path.startsWith("/ai-agent") || path === "/onboarding";
}
