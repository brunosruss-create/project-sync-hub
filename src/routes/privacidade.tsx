import { createFileRoute } from "@tanstack/react-router";
import { LEGAL_ENTITY } from "@/features/marketing/legal-entity";
import { LegalH, LegalP, LegalPage } from "@/features/marketing/legal-page";
import { getPlatformBrand } from "@/lib/platform-brand.functions";

export const Route = createFileRoute("/privacidade")({
  loader: () => getPlatformBrand(),
  component: Privacidade,
});

function Privacidade() {
  const brand = Route.useLoaderData();
  const e = LEGAL_ENTITY;
  return (
    <LegalPage brand={brand} title="Política de privacidade">
      <LegalP>
        Esta política descreve como {e.operator} ({e.company}, {e.taxId}) trata dados pessoais no{" "}
        {e.product}, em conformidade com a Lei nº 13.709/2018 (LGPD).
      </LegalP>
      <LegalH>1. Controlador e contato</LegalH>
      <LegalP>
        O controlador é o operador da plataforma. Contato: {e.email}. O site institucional é {e.site}.
      </LegalP>
      <LegalH>2. Dados que tratamos</LegalH>
      <LegalP>
        Conta: nome, e-mail, senha (hash), eventualmente foto. Workspace: equipe, serviços, agenda,
        departamentos. Atendimento: mensagens, mídias e metadados de conversas no WhatsApp e canais
        oficiais ligados. Uso: logs técnicos para segurança e operação.
      </LegalP>
      <LegalH>3. Finalidades e bases</LegalH>
      <LegalP>
        Execução do contrato (prestar o software de atendimento e agenda); legítimo interesse
        (segurança, prevenção a abuso, melhoria do produto); obrigação legal quando couber. A IA
        processa trechos da conversa e do catálogo para responder e agendar — isso é parte do
        serviço, não um produto à parte.
      </LegalP>
      <LegalH>4. Compartilhamento (subprocessadores)</LegalH>
      <LegalP>
        Hospedagem e entrega do app (Vercel); banco e autenticação (Supabase); fila/worker e, se
        usado, conexão QR (Railway / Evolution); WhatsApp/Instagram/Facebook oficiais (Zernio e
        Meta); modelos de linguagem (Google Gemini). Não vendemos lista de clientes.
      </LegalP>
      <LegalH>5. Isolamento</LegalH>
      <LegalP>
        Cada empresa vê só o próprio workspace. Políticas de acesso no banco (RLS) e filtros no
        servidor existem para esse isolamento.
      </LegalP>
      <LegalH>6. Conservação e direitos</LegalH>
      <LegalP>
        Guardamos enquanto a conta existir e pelos prazos legais. Você pode pedir acesso, correção,
        exclusão ou portabilidade pelo e-mail acima, respeitados limites legais e a necessidade de
        manter o serviço.
      </LegalP>
      <LegalH>7. Cookies</LegalH>
      <LegalP>
        Usamos cookies e armazenamento local essenciais à sessão (login, tema). Não dependemos de
        cookies de publicidade para o app funcionar. Ferramentas de anúncio, se ligadas depois,
        serão descritas aqui.
      </LegalP>
      <LegalH>8. Internacionais</LegalH>
      <LegalP>
        Alguns subprocessadores podem tratar dados fora do Brasil. Adotamos salvaguardas contratuais
        usuais desses provedores.
      </LegalP>
      <LegalP>Atualizaremos esta página quando a operação mudar de forma relevante.</LegalP>
    </LegalPage>
  );
}
