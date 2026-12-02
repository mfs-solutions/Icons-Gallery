export type AuthSession = {
  access_token: string;
  refresh_token: string;
  nonce?: string;
};

type SessionPurpose = 'account' | 'recovery';

function cookieName(purpose: SessionPurpose): string {
  return purpose === 'account' ? '__Host-ig-account' : '__Host-ig-recovery';
}

function encode(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decode(value: string): Uint8Array {
  return Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), character => character.charCodeAt(0));
}

async function encryptionKey(secret: string): Promise<CryptoKey> {
  const raw = decode(secret);
  if (raw.byteLength !== 32) throw new Error('Invalid session key');
  return crypto.subtle.importKey('raw', raw as BufferSource, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

export async function sessionCookie(session: AuthSession, purpose: SessionPurpose, secret: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const maxAge = purpose === 'account' ? 2592000 : 900;
  const data = new TextEncoder().encode(JSON.stringify({ access_token: session.access_token, refresh_token: session.refresh_token, ...(session.nonce ? { nonce: session.nonce } : {}), expires_at: Date.now() + maxAge * 1000 }));
  const encrypted = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(purpose) }, await encryptionKey(secret), data));
  return `${cookieName(purpose)}=${encode(iv)}.${encode(encrypted)}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${maxAge}`;
}

export function clearSessionCookie(purpose: SessionPurpose): string {
  return `${cookieName(purpose)}=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0`;
}

export async function readSession(request: Request, purpose: SessionPurpose, secret: string): Promise<AuthSession | null> {
  try {
    const cookie = request.headers.get('Cookie')?.split(';').map(part => part.trim()).find(part => part.startsWith(`${cookieName(purpose)}=`));
    if (!cookie || cookie.length > 4096) return null;
    const [iv, encrypted, extra] = cookie.slice(cookieName(purpose).length + 1).split('.');
    if (!iv || !encrypted || extra) return null;
    const bytes = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: decode(iv) as BufferSource, additionalData: new TextEncoder().encode(purpose) }, await encryptionKey(secret), decode(encrypted) as BufferSource);
    const session = JSON.parse(new TextDecoder().decode(bytes));
    if (typeof session.access_token !== 'string' || typeof session.refresh_token !== 'string' ||
      typeof session.expires_at !== 'number' || session.expires_at <= Date.now()) return null;
    if (session.nonce !== undefined && typeof session.nonce !== 'string') return null;
    return { access_token: session.access_token, refresh_token: session.refresh_token, ...(session.nonce ? { nonce: session.nonce } : {}) };
  } catch {
    return null;
  }
}