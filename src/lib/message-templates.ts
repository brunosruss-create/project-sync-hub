// Mini template engine — substitui {{var}} pelos valores fornecidos.
// Variáveis ausentes viram string vazia (sem quebrar o texto).
//
// Linha que era SÓ placeholder(s) e ficou vazia some inteira — ex.: a linha
// "{{profissional}}" na confirmação de agendamento quando não há profissional.
// Linha em branco escrita de propósito no modelo é mantida.
export function renderTemplate(
  tpl: string,
  vars: Record<string, string | number | null | undefined>,
): string {
  const fill = (line: string) =>
    line.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key) => {
      const v = vars[key];
      return v === null || v === undefined ? "" : String(v);
    });
  const out: string[] = [];
  for (const line of tpl.split("\n")) {
    const filled = fill(line);
    const onlyPlaceholders = /\{\{\s*\w+\s*\}\}/.test(line) && filled.trim() === "";
    if (onlyPlaceholders) continue;
    out.push(filled);
  }
  return out.join("\n");
}
