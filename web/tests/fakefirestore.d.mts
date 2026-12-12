export function memoryFirestore(options?: { strict?: boolean }): {
  docs: Map<string, Record<string, string>>;
  stats: { gets: number; patches: number; deletes: number };
  accounts: Map<string, { uid: string; password: string }>;
  reset: string[];
  flags: { loginTooOld: boolean };
  fetchFn: (url: string, init?: RequestInit) => Promise<Response>;
  route: (r: any) => unknown;
  handle: (method: string, url: string, body?: string | null, headers?: Record<string, string>) => { status: number; body: string };
};
