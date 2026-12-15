import type { Actions } from "../../server/src/actions";
import { createActionClient } from "./sdk-client";

export const TOKEN_KEY = "kefu-session-token";

const raw = createActionClient<typeof Actions>();

// 每次请求自动带上本机保存的会话令牌；服务端据此校验登录与角色，
// 前端不传、也不靠任何 role 字符串判断权限。
export const api = new Proxy(raw, {
  get(target, prop, receiver) {
    const fn = Reflect.get(target, prop, receiver) as unknown;
    if (typeof fn !== "function") return fn;
    return (args: Record<string, unknown> = {}) => {
      const token = localStorage.getItem(TOKEN_KEY) ?? undefined;
      return (fn as (a: Record<string, unknown>) => Promise<unknown>).call(target, { ...args, sessionToken: token });
    };
  },
}) as typeof raw;

export type { ApiRequest, ApiResponse } from "./sdk-client";
