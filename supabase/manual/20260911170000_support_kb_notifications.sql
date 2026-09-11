-- Notificações in-app dos tickets + seed da base de conhecimento.
-- Aplicar com: npm run migrations:apply

create table if not exists public.support_notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  ticket_id  uuid references public.support_tickets(id) on delete cascade,
  kind       text not null,
  title      text not null,
  body       text not null default '',
  read_at    timestamptz,
  created_at timestamptz not null default now()
);

comment on table public.support_notifications is
  'Avisos in-app de ticket (IA, escala, agente, resolvido). Só o destinatário lê.';

create index if not exists support_notifications_user_unread_idx
  on public.support_notifications (user_id, created_at desc)
  where read_at is null;

alter table public.support_notifications enable row level security;

drop policy if exists "user reads own support notifications" on public.support_notifications;
drop policy if exists "user updates own support notifications" on public.support_notifications;

create policy "user reads own support notifications"
  on public.support_notifications for select to authenticated
  using (user_id = auth.uid());

create policy "user updates own support notifications"
  on public.support_notifications for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

do $$ begin
  alter publication supabase_realtime add table public.support_notifications;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

insert into public.support_kb (title, content, category, source, is_active)
select v.title, v.content, v.category::public.support_ticket_categoria, v.source, true
from (
  values
    (
      'Planos Começar, Recepção e Operação',
      'O ChatZen tem três planos mensais. Começar (R$ 197): WhatsApp (QR ou Oficial), inbox e secretária de IA, até 2 pessoas e 500 conversas/mês. Recepção (R$ 297): isso mais Instagram e Facebook no inbox, departamentos, rodízio e templates Meta; até 5 pessoas e 1.000 conversas/mês. Operação (R$ 497): tudo da Recepção mais publicação nas redes e comentário-para-DM; até 10 pessoas e 1.500 conversas/mês. Conversação = uma pessoa no mesmo canal no mês, não cada mensagem. Tarifas do WhatsApp Oficial são da Meta, à parte. Site: https://www.chatzen.online',
      'cobranca',
      'documentacao'
    ),
    (
      'Garantia de 7 dias',
      'Na primeira mensalidade há garantia de 7 dias. O cliente cancela no painel (Configurações › Planos). Se estiver dentro da janela, o Stripe estorna. Depois da garantia, o cancelamento encerra no fim do ciclo já pago. Atraso (past_due) tem tolerância de 7 dias antes de desconectar as contas Zernio. Não invente prazo maior nem desconto.',
      'cobranca',
      'documentacao'
    ),
    (
      'WhatsApp QR versus WhatsApp Oficial (Cloud)',
      'Há dois jeitos de conectar WhatsApp. QR (Evolution): o cliente aponta a câmera do app no QR em Integrações; é o caminho mais rápido. Oficial / Cloud (Zernio + Meta): precisa de número e templates aprovados; mensagens proativas fora da janela de 24h exigem template. Os dois podem coexistir no produto, mas cada workspace usa o que configurou. "Forbidden" no QR costuma ser chave Evolution diferente da Authentication API Key no Railway.',
      'integracao',
      'documentacao'
    ),
    (
      'Instagram e Facebook no inbox',
      'Inbox de Instagram e Messenger entra no plano Recepção ou Operação, via Zernio (OAuth). O profile na Zernio é zapflow:{owner_user_id} — não mudar, senão as contas se soltam. Publicar posts e automação comentário-para-DM é só no plano Operação. Começar não inclui redes além do WhatsApp.',
      'integracao',
      'documentacao'
    ),
    (
      'O que a secretária de IA do inbox faz',
      'A IA do WhatsApp/Instagram responde o contato do cliente final, dentro do horário e das regras que o workspace configurou (Agente IA). Horário de funcionamento da loja e horário da IA são configs separadas. Ela agenda, tira dúvida do catálogo e transfere para atendente humano do workspace quando a regra pede. Isso NÃO é o suporte deste ticket: aqui o humano da fila é o Super Admin do ChatZen.',
      'duvida_uso',
      'faq'
    ),
    (
      'Como abrir e acompanhar um ticket de suporte',
      'O cliente abre ticket em Configurações › Suporte. A IA do ChatZen tenta resolver com a base de conhecimento. Se não resolver, o ticket vai para a fila do Super Admin. O cliente confirma “A IA resolveu” ou avalia com CSAT depois de resolvido. Reabrir: basta enviar outra mensagem no ticket resolvido/fechado.',
      'duvida_uso',
      'faq'
    ),
    (
      'Atendentes, departamentos e um card aberto',
      'O dono convida atendentes em Configurações › Atendentes. Departamentos e rodízio existem no Recepção/Operação. No Kanban, a identidade do contato (telefone/canal) só pode ter um card aberto por vez — duplicata resolvida fica no arquivo do Super Admin, não some a conversa.',
      'duvida_uso',
      'faq'
    )
) as v(title, content, category, source)
where not exists (
  select 1 from public.support_kb k where k.title = v.title
);

insert into public.schema_manual_migrations (filename)
values ('20260911170000_support_kb_notifications.sql')
on conflict (filename) do nothing;

notify pgrst, 'reload schema';
