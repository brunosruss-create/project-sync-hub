-- Três artigos de uso que faltavam na KB do suporte.
-- Aplicar com: npm run migrations:apply

insert into public.support_kb (title, content, category, source, is_active)
select v.title, v.content, v.category::public.support_ticket_categoria, v.source, true
from (
  values
    (
      'Horário da loja versus horário da IA',
      'São duas configs. Horário de funcionamento do negócio fica em Configurações › Workspace (quando a loja abre, a agenda oferece vagas). Horário da secretária de IA fica em Agente IA: é o intervalo em que ela responde sozinha no WhatsApp/Instagram/Messenger. Fora do horário da IA ela não conversa, mesmo se a loja estiver aberta — a menos que você tenha ligado o aviso automático fora do horário. Follow-up também pode respeitar o horário da IA. Isso não é o suporte deste ticket: aqui quem atende é a IA do ChatZen (produto), não a secretária do inbox.',
      'duvida_uso',
      'faq'
    ),
    (
      'Como cancelar e usar a garantia de 7 dias',
      'Cancelamento é só no painel: Configurações › Planos. Na primeira mensalidade há garantia de 7 dias: cancelar nessa janela estorna no Stripe e as contas oficiais (Zernio) caem na hora. Depois da garantia, o cancelamento vale no fim do ciclo já pago; o WhatsApp Oficial/Instagram/Facebook seguem até lá. Atraso (past_due) tem 7 dias de tolerância antes de desconectar o Zernio. QR/Evolution não entra nessa desconexão. Depois de cancelar, reconectar canais oficiais exige OAuth de novo em Conexões. Não invente desconto nem prazo maior.',
      'cobranca',
      'faq'
    ),
    (
      'Templates Meta e janela de 24 horas no WhatsApp Oficial',
      'No WhatsApp Oficial (Cloud/Zernio) a empresa só inicia conversa fora da janela de 24h com um template aprovado pela Meta. Templates existem a partir do plano Recepção (não no Começar). A janela abre quando o contato escreve; dentro dela o inbox envia mensagem livre. Fora dela, use um template aprovado. Tarifas dessa janela são da Meta, na conta do número — não entram na cota de conversas do ChatZen. QR (Evolution) não usa template da Meta. Se o template estiver pendente ou rejeitado, o envio falha até a Meta aprovar.',
      'integracao',
      'faq'
    )
) as v(title, content, category, source)
where not exists (
  select 1 from public.support_kb k where k.title = v.title
);

insert into public.schema_manual_migrations (filename)
values ('20260911181500_support_kb_faq.sql')
on conflict (filename) do nothing;

notify pgrst, 'reload schema';
