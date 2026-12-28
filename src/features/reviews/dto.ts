export interface ReviewDTO {
  id: string;
  rating: number;
  title: string | null;
  body: string;
  imageUrls: string[];
  authorName: string;
  isVerifiedPurchase: boolean;
  helpfulCount: number;
  votedByMe: boolean;
  createdAt: string;
}

export interface ReviewSummaryDTO {
  avg: number;
  total: number;
  counts: Record<'1' | '2' | '3' | '4' | '5', number>;
}

/** "Cabdi Xasan" → "Cabdi X." — enough identity, no full name in public HTML (11 §8). */
export function displayAuthorName(name: string | null): string {
  if (name === null) return 'Customer';
  const trimmed = name.trim();
  if (trimmed === '') return 'Customer';
  const parts = trimmed.split(/\s+/);
  const first = parts[0] ?? 'Customer';
  if (parts.length < 2) return first;
  const last = parts[parts.length - 1] ?? '';
  const initial = last.charAt(0).toUpperCase();
  return initial === '' ? first : `${first} ${initial}.`;
}
