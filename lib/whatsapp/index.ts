/**
 * Camada de provedor de WhatsApp. O motor (lib/engine.ts) só fala com esta interface.
 * Hoje o provedor é o Kapso (API oficial da Meta). Para trocar no futuro, basta criar
 * outro arquivo que implemente `WhatsAppProvider` e registrá-lo abaixo.
 */
import { kapso } from "./kapso";

export interface IncomingMessage {
  instance: string;     // phone_number_id do número que recebeu/enviou
  waId: string;         // id da mensagem (wamid)
  phone: string;        // telefone do contato (só dígitos)
  fromMe: boolean;      // true = mensagem enviada pelo número
  origin?: string;      // cloud_api (nós) | business_app (celular) | history_sync
  pushName: string;
  text: string;
}

export interface ParsedEvent {
  type: "message" | "ignore";
  instance: string;
  message?: IncomingMessage;
}

export type TemplateParam = { name?: string; value: string };
export type TemplateSend = { name: string; language: string; bodyParams: TemplateParam[]; headerParams?: TemplateParam[] };

export interface WhatsAppProvider {
  id: string;
  sendText(phoneNumberId: string, to: string, text: string): Promise<{ waId?: string; phone: string }>;
  sendTemplate(phoneNumberId: string, to: string, tpl: TemplateSend): Promise<{ waId?: string; phone: string }>;
  typing(phoneNumberId: string, inboundWaId: string): Promise<void>;
  verifyWebhook(rawBody: string, headers: Headers): boolean;
  parseWebhook(body: any, headers: Headers): ParsedEvent[];
}

const providers: Record<string, WhatsAppProvider> = { kapso };

export function getProvider(id?: string | null): WhatsAppProvider {
  return providers[id || "kapso"] ?? kapso;
}
