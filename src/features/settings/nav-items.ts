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
} from "lucide-react";

/**
 * Itens do submenu de Configurações. Vive fora do SettingsLayout porque o
 * flyout do rail (app-sidebar) mostra a mesma lista — duas cópias divergiriam
 * no primeiro item novo.
 */
export type SettingsEntry =
  | { kind: "section"; label: string }
  | { kind: "item"; label: string; to: string; icon: React.ComponentType<{ size?: number }> };

export const SETTINGS_ITEMS: SettingsEntry[] = [
  { kind: "section", label: "Conta" },
  { kind: "item", label: "Perfil", to: "/settings/profile", icon: UserIcon },
  { kind: "item", label: "Negócio", to: "/settings/workspace", icon: Building2 },
  { kind: "item", label: "Agente IA", to: "/ai-agent", icon: Bot },
  { kind: "section", label: "Pessoas" },
  { kind: "item", label: "Atendentes", to: "/settings/team", icon: Users },
  { kind: "item", label: "Profissionais", to: "/settings/professionals", icon: Briefcase },
  { kind: "section", label: "Textos" },
  { kind: "item", label: "Mensagens", to: "/settings/messages", icon: MessageSquare },
  { kind: "item", label: "Respostas rápidas", to: "/settings/quick-replies", icon: Zap },
  { kind: "item", label: "Planos", to: "/settings/plano", icon: CreditCard },
  { kind: "section", label: "Ajuda" },
  { kind: "item", label: "Suporte", to: "/settings/suporte", icon: LifeBuoy },
];

/** A engrenagem do rail acende em qualquer uma destas rotas. */
export function isSettingsPath(path: string): boolean {
  return path.startsWith("/settings") || path.startsWith("/ai-agent") || path === "/onboarding";
}
