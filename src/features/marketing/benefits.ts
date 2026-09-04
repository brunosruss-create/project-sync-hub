export const MARKETING_BENEFITS = [
  {
    eyebrow: "Atendimento",
    title: "Ela responde em segundos, mesmo fora do balcão",
    text: "A mensagem chega no WhatsApp e a secretária já responde: entende o pedido, explica serviço, duração e preço a partir do que você cadastrou. Sua equipe não fica presa ao celular. A partir do Recepção, ela atende também no Instagram Direct e no Facebook Messenger, no mesmo inbox.",
    result: "Nenhum cliente esperando resposta.",
    scene: "conversation" as const,
  },
  {
    eyebrow: "Agenda",
    title: "Ela mesma marca — e não marca em cima de outro horário",
    text: "A secretária consulta a agenda do profissional, oferece um horário livre, espera o cliente confirmar e só então grava o agendamento. Ela respeita o horário de funcionamento e recusa horário já ocupado. Ninguém da equipe precisa digitar nada.",
    result: "Horário na agenda sem passar pela sua mão.",
    scene: "schedule" as const,
  },
  {
    eyebrow: "Equipe",
    title: "Quando precisa de gente, a conversa chega pronta",
    text: "Pedido fora do padrão, cliente irritado ou assunto que exige decisão: a conversa vai para a pessoa ou o departamento certo, com todo o histórico. O rodízio distribui entre os atendentes e o Kanban mostra o que ainda está esperando.",
    result: "Transferência com contexto, sem resposta duplicada.",
    scene: "kanban" as const,
  },
  {
    eyebrow: "Relacionamento",
    title: "Lembrete antes, pesquisa de satisfação depois",
    text: "Assim que o horário é marcado, a confirmação sai na hora e o lembrete fica programado para antes do atendimento. Depois que a conversa é resolvida, a pesquisa de satisfação vai sozinha pelo WhatsApp.",
    result: "Menos falta, sem ninguém repetindo mensagem.",
    scene: "timeline" as const,
  },
  {
    eyebrow: "Controle",
    title: "Você define o que ela pode dizer",
    text: "Serviços, profissionais, horários, departamentos, informações do negócio e o jeito de falar são definidos por você. O horário em que a secretária responde é separado do horário de funcionamento, e você decide quando ela chama a equipe.",
    result: "Automático sem sair do seu jeito de atender.",
    scene: "settings" as const,
  },
] as const;

export const RESULT_STRIP = [
  "Horário marcado sem ninguém digitar",
  "Agenda sem conflito",
  "Confirmação e lembrete automáticos",
  "Transferência com histórico",
] as const;
