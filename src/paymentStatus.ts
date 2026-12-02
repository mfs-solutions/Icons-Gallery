export type PaymentResult =
  | { status: 'success'; plan: 'gold' | 'platinum'; startDate: string }
  | { status: 'failed' | 'cancelled' | 'pending' | 'unverified' | 'sign-in' };

export function parsePaymentStatus(value: unknown): PaymentResult {
  if (!value || typeof value !== 'object') return { status: 'unverified' };
  const result = value as Record<string, unknown>;
  if (result.status === 'failed' || result.status === 'cancelled' || result.status === 'pending') return { status: result.status };
  if (result.status !== 'success' || (result.plan !== 'gold' && result.plan !== 'platinum') || typeof result.startDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(result.startDate)) return { status: 'unverified' };
  const date = new Date(`${result.startDate}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== result.startDate) return { status: 'unverified' };
  return { status: 'success', plan: result.plan, startDate: result.startDate };
}