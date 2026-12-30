# Agentes WhatsApp

**Painel para criar agentes de IA que prospectam e atendem clientes pelo WhatsApp, cada um especialista num segmento.**

Você conecta os números de WhatsApp (o seu ou os dos clientes) e dá a cada número um agente, como "Ana, consultora de consórcio" ou "Leo, vendedor de celulares".
Cada agente tem um jeito de falar e uma base de conhecimento. Depois é só importar uma lista de contatos e iniciar uma campanha: o agente puxa conversa, responde as dúvidas, percebe quem tem interesse e chama alguém da equipe na hora certa.
Tudo aparece ao vivo numa tela parecida com a do WhatsApp, e dá para assumir qualquer conversa com um clique.

[![Veja o agente funcionando (vídeo de 40 s)](docs/demo-capa.jpg)](docs/demo.mp4)

<sub>▶️ Clique na imagem para ver o vídeo. Demonstração ilustrativa, com dados fictícios.</sub>

| | |
|---|---|
| **Front e back** | Next.js 16 (App Router, TypeScript), React 19, Tailwind CSS 4 |
| **Banco e login** | Supabase (Postgres, Auth, Realtime, RLS, pg_cron) |
| **WhatsApp** | API oficial da Meta, via [Kapso](https://kapso.ai) |
| **IA** | Claude (Anthropic) |
| **Hospedagem** | Vercel |

## O que o painel faz

- **Clientes e números:** cada cliente tem os próprios números, agentes e listas.
  - Para conectar um número, o painel gera um link: o cliente entra com o Facebook e pronto.
  - No modo coexistência, ele continua usando o app WhatsApp Business no celular.
- **Agentes por segmento:** persona, objetivo e base de conhecimento, com modelos prontos de Consórcio e Celulares. Um simulador permite testar o agente antes de ligar.
- **Campanhas:** número + agente + lista + modelo aprovado pela Meta, com intervalo aleatório entre envios, limite diário e horário comercial.
- **Conversas ao vivo:** lista com filtros (precisa de humano, interessados, com IA) e chat em tempo real. Uma chave liga e desliga a IA em cada conversa.
- **Funil automático:** cada contato passa por novo → contatado → conversando → interessado, sem interesse ou não contatar.

## Como o agente decide

```mermaid
flowchart TD
  L[Lista de contatos] -->|modelo aprovado| W((WhatsApp))
  W -->|resposta| H[Webhook assinado]
  H --> A{Agente de IA<br/>com a base de conhecimento}
  A -->|dúvida respondida| W
  A -->|#INTERESSADO| Q[Lead quente 🔥<br/>vai para a equipe]
  A -->|#HUMANO| P[IA pausa<br/>a equipe assume]
  A -->|#SEM_INTERESSE| S[Agente para<br/>e volta em 30 dias]
  H -->|"sair", "pare"| O[Nunca mais é chamado]
```

## Destaques técnicos

- **Respeito ao "não", aplicado no código.**
  - O agente marca o resultado de cada resposta com uma tag (`#INTERESSADO`, `#SEM_INTERESSE` ou `#HUMANO`) e o motor aplica a regra.
  - Quem não quer conversa só volta a ser chamado depois do prazo, com outra mensagem.
  - Quem pede para sair sai da lista para sempre.
- **Regras da Meta embutidas.**
  - A primeira mensagem é sempre um modelo aprovado.
  - Texto livre só vai dentro da janela de 24 horas, e o painel avisa quando ela está para fechar.
  - A qualidade de cada número aparece na tela.
- **Respostas naturais.**
  - O agente espera a pessoa terminar de digitar e junta várias mensagens numa resposta só.
  - Mostra "digitando…" e divide a resposta em até 3 balões.
- **Sem atropelar humanos.** Se alguém responde pelo celular ou pelo painel, a IA sai daquela conversa.
- **Disparo seguro em paralelo.** Uma trava atômica no banco impede que duas execuções do agendador mandem a mesma mensagem.
- **Segurança.**
  - RLS em todas as tabelas.
  - Chaves secretas só no servidor.
  - Webhook verificado por HMAC-SHA256, com comparação em tempo constante.
  - Link de conexão assinado, para ninguém ligar um número à conta de outra pessoa.
- **Provedor trocável.** O WhatsApp fica atrás de uma interface (`lib/whatsapp/`). Trocar o Kapso por outro provedor exige um único arquivo novo.

## Estrutura

```
app/(painel)/     Telas: início, conversas, clientes, números, agentes, listas, campanhas
app/api/          Webhook, disparador, conexão de números, modelos e envio manual
lib/engine.ts     Motor: mensagens recebidas, resultados da IA e campanhas
lib/ai.ts         Prompt do agente e chamadas ao Claude
lib/whatsapp/     Interface do provedor + implementação Kapso
lib/kapso-platform.ts  Clientes, links de conexão, números, webhooks e modelos
```

## Como rodar

O passo a passo completo (variáveis de ambiente, Supabase, Vercel e Kapso) está em **[LEIA-ME.md](LEIA-ME.md)**.

```bash
npm install
cp .env.example .env.local   # preencha as chaves
npm run dev
```

> **Em desenvolvimento.** O painel ainda não foi testado com uma conta real do Kapso em produção. Ideias e feedback são bem-vindos.
