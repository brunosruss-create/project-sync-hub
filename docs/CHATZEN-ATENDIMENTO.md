# Atendimento oficial ChatZen

Só o workspace Super Admin (`brunorusso2607@gmail.com`). Não alterar o prompt base global nem o segmento Outro.

Textos canônicos no código: `src/lib/chatzen-atendimento.ts`.

## Segmento

- Nome: ChatZen (interno)
- Slug: `chatzen_interno`
- Ativo: não (não aparece no onboarding dos clientes)
- Assistente: Sofia / Amigável
- Transferência: humano, atendente, bruno, reclamação
- Campos obrigatórios e informações gerais: vazios

Prompt do segmento: ver `CHATZEN_SEGMENT_PROMPT`.

## Workspace

- Negócio: ChatZen
- Site: https://www.chatzen.online
- Descrição: `CHATZEN_BUSINESS_DESCRIPTION`
- Instruções específicas: `CHATZEN_CUSTOM_INSTRUCTIONS`
- Agendar / remarcar / cancelar: desligados
- `ai_required_fields`: vazio
- Papel: consultora que recomenda um plano e leva ao link de pagamento
- Contexto: não repetir apresentação nem o catálogo; pergunta de canal sem preço; sem fato aleatório
- Demo: uma frase, uma vez (este atendimento é o que a IA faz no número dela)
- Link: um URL por plano; se já mandou, remeter ao anterior; troca de plano = um link novo

## Planos (serviços)

Preço sempre informar. Links de signup (lead sem conta):

| Plano | Preço | Signup |
|---|---|---|
| Começar | R$ 197/mês | https://www.chatzen.online/signup?plan=comecar |
| Recepção | R$ 297/mês | https://www.chatzen.online/signup?plan=recepcao |
| Operação | R$ 497/mês | https://www.chatzen.online/signup?plan=operacao |

Descrições: `CHATZEN_PLANS` em `chatzen-atendimento.ts`.
