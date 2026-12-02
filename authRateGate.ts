interface RateStorage {
  transaction<T>(callback: (transaction: {
    get<T>(key: string): Promise<T | undefined>;
    put<T>(key: string, value: T): Promise<void>;
  }) => Promise<T>): Promise<T>;
}

type RateRecord = { clients: Record<string, number[]>; attempts: number[]; emails?: Record<string, number> };

export class AuthRateGate {
  constructor(private state: { storage: RateStorage }) {}

  async fetch(request: Request): Promise<Response> {
    let client: unknown;
    let emailHash: unknown;
    try { ({ client, emailHash } = await request.json() as { client?: unknown; emailHash?: unknown }); } catch { return new Response(null, { status: 400 }); }
    if (typeof client !== 'string' || client.length === 0 || client.length > 64) return new Response(null, { status: 400 });
    if (emailHash !== undefined && (typeof emailHash !== 'string' || !/^[a-f0-9]{64}$/.test(emailHash))) return new Response(null, { status: 400 });
    const now = Date.now();
    const allowed = await this.state.storage.transaction(async transaction => {
      const record = await transaction.get<RateRecord>('auth-rate') ?? { clients: {}, attempts: [] };
      record.attempts = record.attempts.filter(timestamp => timestamp > now - 300000);
      for (const [address, timestamps] of Object.entries(record.clients)) {
        const recent = timestamps.filter(timestamp => timestamp > now - 300000);
        if (recent.length) record.clients[address] = recent;
        else delete record.clients[address];
      }
      record.emails ??= {};
      for (const [email, timestamp] of Object.entries(record.emails)) {
        if (timestamp <= now - 60000) delete record.emails[email];
      }
      const history = record.clients[client] ?? [];
      if (history.length >= 20 || record.attempts.length >= 500 || (typeof emailHash === 'string' && record.emails[emailHash] !== undefined)) return false;
      history.push(now);
      record.attempts.push(now);
      record.clients[client] = history;
      if (typeof emailHash === 'string') record.emails[emailHash] = now;
      await transaction.put('auth-rate', record);
      return true;
    });
    return allowed ? new Response(null, { status: 204 }) : Response.json({ error: 'Too many requests. Please try again later.' }, { status: 429, headers: { 'Retry-After': '300' } });
  }
}