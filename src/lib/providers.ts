import type { NotificationChannel } from '@prisma/client';
import type { MessageChannel } from '@/features/notifications/ports';
import type { RateSource } from '@/features/currency/ports';
import { OxrRateSource } from '@/features/currency/providers/oxr';
import type { LlmClient } from '@/features/assistant/ports';
import { AnthropicLlmClient } from '@/features/assistant/providers/anthropic';
import { env } from '@/lib/env';
import type { ObjectStorage } from '@/lib/storage/ports';
import { R2Storage } from '@/lib/storage/r2';
import { FakeStorage } from '@tests/fakes/fake-storage';
import { getFakeChannel } from '@tests/fakes/fake-channel';
import { FakeRateSource } from '@tests/fakes/fake-rate-source';
import { FakeLlmClient } from '@tests/fakes/fake-llm';
import {
  TwilioWhatsAppChannel,
  TwilioSmsChannel,
  ResendEmailChannel,
} from '@/features/notifications/channels';

let storageSingleton: ObjectStorage | null = null;

export function getStorage(): ObjectStorage {
  storageSingleton ??=
    env.PROVIDER_MODE === 'fake' ? new FakeStorage(env.NEXT_PUBLIC_MEDIA_HOST) : R2Storage.fromEnv();
  return storageSingleton;
}

/** Convenience binding so callers can `import { storage }`. */
export const storage: ObjectStorage = {
  presignUpload: (k, c, m) => getStorage().presignUpload(k, c, m),
  presignDownload: (k, e, f) => getStorage().presignDownload(k, e, f),
  publicUrl: (k) => getStorage().publicUrl(k),
  put: (k, b, c) => getStorage().put(k, b, c),
  get: (k) => getStorage().get(k),
  delete: (k) => getStorage().delete(k),
};

export function getMessageChannel(channel: NotificationChannel): MessageChannel {
  if (env.PROVIDER_MODE === 'fake') return getFakeChannel(channel);
  switch (channel) {
    case 'WHATSAPP':
      return new TwilioWhatsAppChannel();
    case 'SMS':
      return new TwilioSmsChannel();
    case 'EMAIL':
      return new ResendEmailChannel();
  }
}

let rateSourceSingleton: RateSource | null = null;

export function getRateSource(): RateSource {
  if (rateSourceSingleton) return rateSourceSingleton;
  if (env.PROVIDER_MODE === 'fake') {
    rateSourceSingleton = new FakeRateSource();
    return rateSourceSingleton;
  }
  if (!env.OXR_APP_ID) throw new Error('OXR_APP_ID is required when PROVIDER_MODE=live');
  rateSourceSingleton = new OxrRateSource(env.OXR_APP_ID);
  return rateSourceSingleton;
}

let llmSingleton: LlmClient | null = null;

export function getLlmClient(): LlmClient {
  if (llmSingleton) return llmSingleton;
  if (env.PROVIDER_MODE === 'fake') {
    llmSingleton = new FakeLlmClient();
    return llmSingleton;
  }
  if (!env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is required when PROVIDER_MODE=live');
  llmSingleton = new AnthropicLlmClient(env.ANTHROPIC_API_KEY);
  return llmSingleton;
}

/** Test-only: reset the singleton between integration tests. */
export function __resetLlmClient(): void {
  llmSingleton = null;
}
