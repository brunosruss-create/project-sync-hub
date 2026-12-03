/**
 * Procura texto em português cravado em tela que o cliente vê, fora do catálogo `t()`.
 * Rodar com: npm run i18n:hardcoded
 *
 * Só conta o que chega à tela: nó de texto JSX, toast, placeholder, title,
 * aria-label. Prompt interno da IA fica de fora — ele pode ser PT por design,
 * porque `chatLanguageInstruction` manda a resposta sair no idioma do workspace.
 *
 * Fora do escopo (regra do projeto): Super Admin, logs, `throw new Error`.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = "src";

const SKIP_PATH = [
  "src/i18n/",
  "super-admin",
  "__tests__",
  "routeTree.gen.ts",
  // Prompt e catálogo de conteúdo da IA: texto interno, não é tela.
  "src/lib/ai-eval/",
  "src/features/content-generation/templates/",
  // Landing e jurídico têm tradução em arquivo próprio (landing-i18n.ts).
  "src/features/marketing/plans.ts",
  "src/features/marketing/faq.ts",
  "src/features/marketing/benefits.ts",
  "src/features/marketing/landing-i18n.ts",
  "src/features/marketing/legal-translated.tsx",
  "src/features/marketing/legal-i18n.ts",
  "src/routes/termos.tsx",
  "src/routes/privacidade.tsx",
  // Tela de TESTE interna do simulador de bancos (só gestor de tapeçaria).
  "seat-lab",
];

const ACCENT = /[ãõçáâàéêíóôúÁÂÃÀÉÊÍÓÔÕÚÇ]/;

const PT_WORD =
  /\b(não|nao|são|voc[eê]|est[áã]|ser[áã]|ent[ãa]o|já|até|também|ainda|agora|apenas|precisa|criar|editar|excluir|salvar|enviar|conversa|conversas|mensagem|mensagens|cliente|clientes|equipe|hor[áa]rio|atendimento|plano|planos|nenhum|nenhuma|selecione|escolha|adicionar|remover|carregando|falha|erro|sucesso|aguarde|voltar|cancelar|confirmar|pesquisar|buscar)\b/i;

/** Formas de um texto chegar à tela. */
const SURFACE: { kind: string; re: RegExp }[] = [
  { kind: "jsx", re: />\s*([A-Za-zÀ-ÿ][^<>{}]{3,})\s*</g },
  { kind: "toast", re: /toast\.(?:success|error|info|warning|message)\(\s*"([^"]{3,})"/g },
  { kind: "placeholder", re: /placeholder=\{?\s*"([^"]{3,})"/g },
  { kind: "title", re: /\btitle=\{?\s*"([^"]{3,})"/g },
  { kind: "aria", re: /aria-label=\{?\s*"([^"]{3,})"/g },
  { kind: "label", re: /\blabel:\s*"([^"]{3,})"/g },
  { kind: "description", re: /\bdescription:\s*"([^"]{3,})"/g },
];

/**
 * Dívida conhecida hoje. O script só falha se passar disto — assim o que já
 * existe não trava o time, mas tela nova em português trava.
 */
const BASELINE = 70;

export type Hit = { file: string; line: number; kind: string; text: string };

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry);
    if (statSync(p).isDirectory()) {
      if (entry !== "node_modules") walk(p, out);
    } else if (/\.tsx?$/.test(entry)) {
      out.push(p);
    }
  }
  return out;
}

function norm(file: string): string {
  return file.split("\\").join("/");
}

function skipFile(file: string): boolean {
  const n = norm(file);
  if (/\.(test|spec)\.tsx?$/.test(n)) return true;
  return SKIP_PATH.some((frag) => n.includes(frag));
}

function skipLine(line: string): boolean {
  const s = line.trim();
  if (!s) return true;
  if (s.startsWith("//") || s.startsWith("*") || s.startsWith("/*")) return true;
  if (s.startsWith("import ")) return true;
  if (/console\.(log|warn|error|info|debug)/.test(s)) return true;
  if (/throw new Error\(/.test(s)) return true;
  return false;
}

/** `t("x")` e `t(locale, "x")` já estão traduzidos. */
function stripTranslated(line: string): string {
  return line.replace(/\bt\(\s*(?:[A-Za-z_$][\w$]*\s*,\s*)?"[^"]*"(?:\s*,[^)]*)?\)/g, "«t»");
}

function isPt(text: string): boolean {
  return ACCENT.test(text) || PT_WORD.test(text);
}

export function findHardcodedPt(): Hit[] {
  const hits: Hit[] = [];
  for (const file of walk(ROOT)) {
    if (skipFile(file)) continue;
    const lines = readFileSync(file, "utf8").split(/\r?\n/);
    lines.forEach((raw, i) => {
      if (skipLine(raw)) return;
      const line = stripTranslated(raw);
      for (const { kind, re } of SURFACE) {
        re.lastIndex = 0;
        let m: RegExpExecArray | null;
        while ((m = re.exec(line))) {
          const text = m[1].trim();
          if (!isPt(text)) continue;
          if (/^[{}<>/\s]*$/.test(text)) continue;
          hits.push({
            file: norm(relative(".", file)),
            line: i + 1,
            kind,
            text: text.slice(0, 90),
          });
        }
      }
    });
  }
  return hits;
}

if (process.argv[1]?.includes("check-i18n-hardcoded")) {
  const hits = findHardcodedPt();
  const byFile = new Map<string, Hit[]>();
  for (const h of hits) {
    const arr = byFile.get(h.file) ?? [];
    arr.push(h);
    byFile.set(h.file, arr);
  }
  const ordered = [...byFile.entries()].sort((a, b) => b[1].length - a[1].length);

  console.log(`texto PT visível fora do t(): ${hits.length} em ${ordered.length} arquivos\n`);
  for (const [file, arr] of ordered) {
    console.log(`${String(arr.length).padStart(3)}  ${file}`);
    for (const h of arr.slice(0, 3)) console.log(`      L${h.line} [${h.kind}] ${h.text}`);
  }
  console.log(`\nteto atual: ${BASELINE}. Meta: chegar a zero.`);
  if (hits.length > BASELINE) {
    console.error(`\nREGRESSÃO: ${hits.length - BASELINE} texto(s) novo(s) fora do t().`);
    process.exitCode = 1;
  }
}
