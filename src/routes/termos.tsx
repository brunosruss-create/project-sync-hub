import { createFileRoute } from "@tanstack/react-router";
import { LEGAL_ENTITY } from "@/features/marketing/legal-entity";
import { LegalH, LegalP, LegalPage } from "@/features/marketing/legal-page";
import { getPlatformBrand } from "@/lib/platform-brand.functions";

export const Route = createFileRoute("/termos")({
  loader: () => getPlatformBrand(),
  component: Termos,
});

function Termos() {
  const brand = Route.useLoaderData();
  const e = LEGAL_ENTITY;
  return (
    <LegalPage brand={brand} title="Termos de uso">
      <LegalP>
        Estes termos regulam o uso da plataforma {e.product} ({e.site}), operada por {e.operator} (
        {e.company}, {e.taxId}). Ao criar conta ou usar o serviço, você concorda com este texto.
      </LegalP>
      <LegalH>1. O que é o chatzen</LegalH>
      <LegalP>
        O chatzen é um software de atendimento comercial via WhatsApp (e canais oficiais
        associados), com agenda, equipe e um agente de IA operado por nós. Não vendemos o WhatsApp
        da Meta nem substituímos o contrato de vocês com a Meta.
      </LegalP>
      <LegalH>2. Conta e workspace</LegalH>
      <LegalP>
        Cada empresa usa um workspace isolado. Você é responsável pelas credenciais, pelos membros
        que convida e pelo conteúdo enviado aos clientes. Uso indevido (spam, golpe, conteúdo
        ilícito) pode encerrar o acesso.
      </LegalP>
      <LegalH>3. Planos, pagamento e garantia</LegalH>
      <LegalP>
        Os preços e recursos aplicáveis são os apresentados na contratação. A assinatura é
        recorrente e a primeira mensalidade poderá ser devolvida se você solicitar em até 7 dias,
        pelos canais oficiais da conta. Conversas cobradas pela Meta no número (WABA) não são
        reembolsadas pelo chatzen.
      </LegalP>
      <LegalH>4. WhatsApp Oficial, QR e terceiros</LegalH>
      <LegalP>
        A conexão oficial usa a API da Meta através de parceiro (Zernio). A conexão por QR usa
        infraestrutura própria (Evolution) e carrega risco de restrição pela Meta — o produto avisa
        isso na tela. Recursos de inteligência artificial são processados por provedores
        especializados como parte do serviço.
      </LegalP>
      <LegalH>5. Disponibilidade</LegalH>
      <LegalP>
        Buscamos operar de forma contínua, sem garantir ausência de falhas de internet, da Meta, da
        IA ou de subprocessadores. Manutenção pode ocorrer com aviso razoável.
      </LegalP>
      <LegalH>6. Propriedade intelectual</LegalH>
      <LegalP>
        O software, a marca chatzen e os materiais da plataforma são nossos ou de licenciadores. O
        conteúdo das conversas e o cadastro da empresa continuam de vocês.
      </LegalP>
      <LegalH>7. Limitação</LegalH>
      <LegalP>
        Na medida permitida pela lei brasileira, não respondemos por lucros cessantes, no-show de
        clientes ou bloqueio do número pela Meta. A responsabilidade, quando existir, limita-se aos
        valores pagos ao chatzen nos 3 meses anteriores ao fato.
      </LegalP>
      <LegalH>8. Foro</LegalH>
      <LegalP>
        Aplica-se a legislação brasileira. Foro da comarca do domicílio do operador, salvo direito
        do consumidor a foro próprio.
      </LegalP>
      <LegalP>Dúvidas: {e.email}.</LegalP>
    </LegalPage>
  );
}
