# Agentes WhatsApp — painel de agentes de IA

Painel para conectar números de WhatsApp (seu ou dos clientes), dar a cada número um agente de IA
de um segmento (consórcio, celulares…), importar listas e deixar o agente chamar os contatos.
As conversas aparecem ao vivo numa tela parecida com a do WhatsApp.

O WhatsApp funciona pelo **Kapso**, que usa a **API oficial da Meta**: o número não corre o risco de banimento que existe nas APIs não oficiais.

## O que já está pronto
- **Banco de dados** no Supabase, projeto `agentes-whatsapp` (São Paulo), com as tabelas e a segurança (RLS) já aplicadas.
- **Código** desta pasta: Next.js 16 + Supabase + Kapso (API oficial do WhatsApp) + Claude.

## Telas
| Tela | Para quê |
|---|---|
| Início | Números conectados, mensagens do dia, leads quentes, primeiros passos |
| Conversas | Chat ao vivo; liga/desliga a IA por conversa; responder manualmente |
| Clientes | Cada cliente com seus números, agentes e listas |
| Números | Conectar por link do Facebook (você ou o cliente) ou importar do Kapso; escolher o agente; ver a qualidade do número; criar modelos de mensagem |
| Agentes | Persona, objetivo e conhecimento; modelos de Consórcio e Celulares; simulador de conversa |
| Listas | Colar/importar contatos (nome; telefone; observação); estágio de cada contato |
| Campanhas | Número + agente + lista + modelo aprovado, com intervalo, limite diário, horário e retomada |

## Regras automáticas
- **"Não tenho interesse"** → o agente agradece, para e só volta depois de **30 dias** (configurável) com outra mensagem. Máximo de 2 tentativas (configurável).
- **"Pare / sair / não quero receber"** → o contato sai para sempre e recebe uma confirmação.
- **Interesse real** → o contato vira *Interessado* 🔥 e a conversa é marcada para atendimento humano.
- **Pede humano ou a dúvida foge do conhecimento** → a IA pausa e a conversa vai para "Precisa humano".
- **Alguém responde pelo celular ou pelo painel** → a IA sai daquela conversa para não atropelar.
- **Regra das 24 horas (Meta):** a primeira mensagem para quem não falou com o número nas últimas 24h tem que ser um **modelo aprovado**. Depois que a pessoa responde, o agente conversa livremente por 24h. Na tela de conversa, quando a janela fecha, o painel oferece enviar um modelo.
- **Proteção do número:** 60–180 s entre envios, 100/dia (configurável), de segunda a sábado das 9h às 19h, e "digitando…" enquanto a IA responde. A qualidade do número (verde, amarelo ou vermelho) aparece na tela Números.
- **Coexistência:** se o número foi conectado em modo coexistência, quem estiver no app WhatsApp Business continua respondendo pelo celular, e a mensagem aparece no painel como "Você".

## Como colocar no ar (cerca de 10 minutos)

### 1. Publicar na Vercel
1. Crie um repositório no GitHub e envie esta pasta (ou use `npx vercel` dentro dela).
2. Na Vercel: **Add New → Project** → importe o repositório. O framework é detectado sozinho (Next.js).
3. Antes de clicar em Deploy, adicione as **variáveis de ambiente** abaixo.

### 2. Variáveis de ambiente
| Nome | Valor |
|---|---|
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → projeto **agentes-whatsapp** → Settings → API Keys → **service_role** (ou uma secret key) |
| `KAPSO_API_KEY` | Kapso → Integrations → API keys (chave do projeto) |
| `ANTHROPIC_API_KEY` | Chave da API da Anthropic (console.anthropic.com) |
| `WEBHOOK_SECRET` | Uma senha longa qualquer (protege o webhook e assina as mensagens do Kapso) |
| `CRON_SECRET` | Outra senha longa qualquer (protege o disparador) |
| `ANTHROPIC_MODEL` | *(opcional)* padrão: `claude-sonnet-5-5` |
| `APP_URL` | *(opcional)* URL final do app, ex.: `https://agentes.seudominio.com` |

Para gerar as senhas: `openssl rand -hex 24`.

### 3. Ligar o disparador das campanhas (uma vez)
No Supabase → SQL Editor, rode (troque a URL e o CRON_SECRET):
```sql
select cron.schedule('disparar-campanhas', '* * * * *', $$
  select net.http_get(url := 'https://SEU-APP.vercel.app/api/cron/dispatch?token=SEU_CRON_SECRET');
$$);
```
O disparador roda a cada minuto e respeita o intervalo, o limite e o horário de cada campanha.

### 4. Primeiro acesso
Abra o app. O **primeiro** cadastro vira a conta dona do painel e, depois dele, ninguém mais consegue criar conta.
Siga os "Primeiros passos" da tela inicial.

### 5. Conectar números e criar modelos
1. **Números → Conectar número → Novo número**: o painel gera um link. Abra você mesma ou mande para o cliente pelo botão "Copiar mensagem". A pessoa entra com o Facebook da empresa e escolhe *coexistência* (continua usando o app) ou *dedicado*. Quando terminar, o número aparece como conectado sozinho.
   - Se o número já está no seu Kapso, use **Já está no Kapso** e escolha da lista.
   - O painel cadastra sozinho o webhook do número no Kapso.
2. **Números → Modelos de mensagem → Novo modelo**: escreva a abertura (ex.: "Oi {{1}}, aqui é a {{2}} da Consórcio Prime…"). Ela vai para aprovação da Meta, que costuma levar de minutos a algumas horas. Na categoria *Marketing*, deixe o rodapé "Responda SAIR…".
3. Na campanha, escolha o modelo e diga o que entra em cada variável (primeiro nome, nome do agente etc.).

## Onde fica a integração com o Kapso
- `lib/whatsapp/kapso.ts`: enviar texto, enviar modelo, "digitando…", verificar a assinatura e ler o webhook.
- `lib/kapso-platform.ts`: clientes, links de conexão, números, webhooks e modelos.
- `lib/whatsapp/index.ts`: interface comum. Para trocar de provedor um dia, basta implementar essa interface.

## Avisos importantes
- A API oficial cobra por modelo enviado (marketing é a categoria mais cara), e a cobrança vem pela Meta/Kapso. Respostas dentro das 24h não pagam.
- A Meta limita quantas pessoas novas cada número pode chamar por dia (começa em 250 e sobe conforme a qualidade). Use listas de pessoas que deram consentimento (LGPD): bloqueios e denúncias derrubam a qualidade do número.
- Áudios, imagens e documentos chegam como "[áudio]", "[imagem]" etc. A IA pede para a pessoa escrever, se precisar.
- O conhecimento do agente é texto. Para PDF, copie o conteúdo e cole no campo de conhecimento.
