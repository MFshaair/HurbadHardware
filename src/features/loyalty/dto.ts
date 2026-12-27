import type { LoyaltyTxType } from '@prisma/client';

export interface LoyaltyTxDTO {
  id: string;
  type: LoyaltyTxType;
  points: number;
  orderNumber: string | null;
  note: string | null;
  expiresAt: string | null;
  createdAt: string;
}

export interface LoyaltySummaryDTO {
  balance: number;
  expiringSoon: { points: number; at: string }[];
  ledger: LoyaltyTxDTO[];
}
