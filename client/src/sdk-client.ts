import { QueryClient } from "@tanstack/react-query";

export const spaceQueryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, refetchOnWindowFocus: false, staleTime: 5_000 },
    mutations: { retry: 0 },
  },
});

export type ApiRequest<A, K extends keyof A> = any;
export type ApiResponse<A, K extends keyof A> = any;

type ActionFn = (args?: Record<string, unknown>) => Promise<any>;

export function createActionClient<T>(): T {
  return new Proxy({} as T, {
    get(_target, prop) {
      if (typeof prop !== "string") return undefined;
      const fn: ActionFn = async (args = {}) => {
        const res = await fetch(`/api/action/${encodeURIComponent(prop)}`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(args),
        });
        const text = await res.text();
        let payload: any = null;
        try { payload = text ? JSON.parse(text) : null; } catch { payload = null; }
        if (!res.ok) {
          throw new Error(payload?.error || `请求失败（HTTP ${res.status}）`);
        }
        return payload?.data ?? payload;
      };
      return fn;
    },
  });
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function SafeAreaTopScrim(): null {
  return null;
}
