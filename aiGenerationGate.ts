interface GateRecord {
  lease?: { token: string; expires: number };
  clients: Record<string, number[]>;
  attempts?: number[];
}

interface GateStorage {
  transaction<T>(callback: (transaction: {
    get<T>(key: string): Promise<T | undefined>;
    put<T>(key: string, value: T): Promise<void>;
  }) => Promise<T>): Promise<T>;
}

export class AiGenerationGate {
  constructor(private state: { storage: GateStorage }) {}

  async fetch(request: Request): Promise<Response> {
    const input = await request.json() as { action?: string; client?: string; token?: string };
    if (input.action === 'acquire' && typeof input.client === 'string' && input.client.length <= 64 && input.client.length > 0) {
      const now = Date.now();
      const token = crypto.randomUUID();
      const result = await this.state.storage.transaction(async transaction => {
        const record = await transaction.get<GateRecord>('gate') ?? { clients: {} };
        if (record.lease && record.lease.expires > now) return 'busy';
        record.attempts = (record.attempts ?? []).filter(timestamp => timestamp > now - 60 * 60 * 1000);
        if (record.attempts.length >= 30) return 'limited';
        for (const [client, timestamps] of Object.entries(record.clients)) {
          const recent = timestamps.filter(timestamp => timestamp > now - 60 * 60 * 1000);
          if (recent.length) record.clients[client] = recent;
          else delete record.clients[client];
        }
        const history = record.clients[input.client!] ?? [];
        if (history.length >= 10) return 'limited';
        history.push(now);
        record.attempts.push(now);
        record.clients[input.client!] = history;
        record.lease = { token, expires: now + 5 * 60 * 1000 };
        await transaction.put('gate', record);
        return 'acquired';
      });
      if (result !== 'acquired') return Response.json({ error: result }, { status: 429, headers: { 'Retry-After': result === 'busy' ? '10' : '3600' } });
      return Response.json({ token });
    }
    if (input.action === 'release' && typeof input.token === 'string') {
      await this.state.storage.transaction(async transaction => {
        const record = await transaction.get<GateRecord>('gate');
        if (record && record.lease?.token === input.token) {
          delete record.lease;
          await transaction.put('gate', record);
        }
      });
      return new Response(null, { status: 204 });
    }
    return Response.json({ error: 'Invalid gate request.' }, { status: 400 });
  }
}