export {
  requestNotification,
  dispatch,
  resolveRecipient,
  buildChannelChain,
  type RequestNotificationInput,
  type DispatchInput,
  type Recipient,
} from './service';
export { TEMPLATES, whatsappContentSid, whatsappVariables, renderSms } from './templates';
export type { MessageChannel, OutboundMessage, SendResult } from './ports';
