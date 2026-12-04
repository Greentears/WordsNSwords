export function memoryFirestore(): {
  docs: Map<string, Record<string, string>>;
  stats: { gets: number; patches: number };
  fetchFn: (url: string, init?: RequestInit) => Promise<Response>;
  route: (r: any) => unknown;
  handle: (method: string, url: string, body?: string | null) => { status: number; body: string };
};
