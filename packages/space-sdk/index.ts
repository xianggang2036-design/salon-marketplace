import { z } from "zod";

export { z };

export type Ctx = {
  db: <T = unknown>() => any;
  inference: {
    complete: (prompt: string | string[], options?: any) => Promise<any>;
  };
  tool: {
    web_search: (query: string, options?: any) => Promise<any>;
    generate_media: (prompt: string, options?: any) => Promise<any>;
  };
  invalidateQueries: () => void;
};

export type Action = {
  description: string;
  request: z.ZodTypeAny;
  response?: z.ZodTypeAny;
  handler: (ctx: Ctx, args: any) => Promise<any>;
};

export type ActionsModule = Record<string, Action>;

export function defineAction<T extends Action>(action: T): T {
  return action;
}

export function createActionClient<T>(): T {
  throw new Error("createActionClient is only available from @hatch/space-sdk/client");
}
