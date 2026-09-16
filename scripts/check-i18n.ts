/**
 * Confere se en.ts e es.ts têm as mesmas chaves que pt.ts.
 * Rodar com: npm run i18n:check
 */
import { catalogKeyDiff } from "../src/i18n/t.ts";

const diffs = catalogKeyDiff();
const broken = diffs.filter((d) => d.missing.length > 0 || d.extra.length > 0);
if (broken.length === 0) {
  console.log("i18n: PT, EN e ES com as mesmas chaves.");
  process.exit(0);
}
for (const d of broken) {
  if (d.missing.length) console.error(`${d.locale}: faltam ${d.missing.join(", ")}`);
  if (d.extra.length) console.error(`${d.locale}: sobram ${d.extra.join(", ")}`);
}
process.exit(1);
