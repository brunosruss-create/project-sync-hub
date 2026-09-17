import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "../../..");

describe("página de envio em massa sem copy PT solta", () => {
  it("a rota só monta o feature i18n", () => {
    const route = fs.readFileSync(
      path.join(ROOT, "src/routes/_authenticated.conversations.broadcast.tsx"),
      "utf8",
    );
    expect(route).toContain("BroadcastPage");
    expect(route).not.toContain("Enviar para vários");
    expect(route).not.toContain("Envio iniciado");
  });

  it("a feature usa chaves broadcast.*", () => {
    const page = fs.readFileSync(path.join(ROOT, "src/features/broadcast/broadcast-page.tsx"), "utf8");
    expect(page).toContain('t("broadcast.title")');
    expect(page).toContain('t("broadcast.selectAll")');
    expect(page).toContain('t("broadcast.filterByTag")');
    expect(page).toContain('t("broadcast.manageTemplates")');
    expect(page).not.toContain('to="/connections"');
    expect(page).not.toContain("Enviar para vários");
    expect(page).not.toContain("Todas as tags");
  });
});
