-- Reescreve artigos da KB sem nomes internos (Evolution, Zernio, Railway, zapflow).
-- Só UPDATE por title. Sem DDL.
-- Aplicar com: npm run migrations:apply

update public.support_kb
set content = 'São duas configs. Horário de funcionamento do negócio fica em Configurações › Workspace (quando a loja abre, a agenda oferece vagas). Horário da secretária de IA fica em Agente IA: é o intervalo em que ela responde sozinha no WhatsApp, Instagram ou Messenger. Fora do horário da IA ela não conversa, mesmo se a loja estiver aberta — a menos que você tenha ligado o aviso automático fora do horário. Follow-up também pode respeitar o horário da IA. Isso não é o suporte deste ticket: aqui quem atende é a assistente do ChatZen (produto), não a secretária do inbox.'
where title = 'Horário da loja versus horário da IA';

update public.support_kb
set content = 'Cancelamento é só no painel: Configurações › Planos. Na primeira mensalidade há garantia de 7 dias: cancelar nessa janela estorna no Stripe e as contas oficiais (WhatsApp Oficial, Instagram e Facebook) caem na hora. Depois da garantia, o cancelamento vale no fim do ciclo já pago; o WhatsApp Oficial, Instagram e Facebook seguem até lá. Atraso no pagamento tem 7 dias de tolerância antes de desconectar os canais oficiais. WhatsApp por QR não entra nessa desconexão. Depois de cancelar, reconectar canais oficiais exige autorizar de novo em Integrações. Não invente desconto nem prazo maior.'
where title = 'Como cancelar e usar a garantia de 7 dias';

update public.support_kb
set content = 'No WhatsApp Oficial a empresa só inicia conversa fora da janela de 24h com um template aprovado pela Meta. Templates existem a partir do plano Recepção (não no Começar). A janela abre quando o contato escreve; dentro dela o inbox envia mensagem livre. Fora dela, use um template aprovado. Tarifas dessa janela são da Meta, na conta do número — não entram na cota de conversas do ChatZen. WhatsApp por QR não usa template da Meta. Se o template estiver pendente ou rejeitado, o envio falha até a Meta aprovar.'
where title = 'Templates Meta e janela de 24 horas no WhatsApp Oficial';

update public.support_kb
set content = 'Na primeira mensalidade há garantia de 7 dias. O cliente cancela no painel (Configurações › Planos). Se estiver dentro da janela, o Stripe estorna. Depois da garantia, o cancelamento encerra no fim do ciclo já pago. Atraso no pagamento tem tolerância de 7 dias antes de desconectar WhatsApp Oficial, Instagram e Facebook. Não invente prazo maior nem desconto.'
where title = 'Garantia de 7 dias';

update public.support_kb
set title = 'WhatsApp por QR versus WhatsApp Oficial',
    content = 'Há dois jeitos de conectar WhatsApp. WhatsApp por QR: aponte a câmera do app no QR em Integrações; é o caminho mais rápido. WhatsApp Oficial: precisa de número e templates aprovados pela Meta; mensagens proativas fora da janela de 24h exigem template. Cada workspace usa um dos dois. Se o QR não aparecer, tente de novo ou abra um ticket.'
where title = 'WhatsApp QR versus WhatsApp Oficial (Cloud)';

update public.support_kb
set content = 'Inbox de Instagram e Messenger entra no plano Recepção ou Operação, com autorização da conta em Integrações. Publicar posts e automação comentário-para-DM é só no plano Operação. Começar não inclui redes além do WhatsApp.'
where title = 'Instagram e Facebook no inbox';

update public.support_kb
set content = 'O cliente abre ticket em Configurações › Suporte. A assistente do ChatZen tenta resolver com a base de conhecimento. Se não resolver, o ticket vai para uma pessoa da equipe. O cliente confirma “Isso resolveu” ou avalia com CSAT depois de resolvido. Reabrir: basta enviar outra mensagem no ticket resolvido/fechado.'
where title = 'Como abrir e acompanhar um ticket de suporte';

insert into public.schema_manual_migrations (filename)
values ('20260911233000_support_kb_friendly_copy.sql')
on conflict (filename) do nothing;

notify pgrst, 'reload schema';
