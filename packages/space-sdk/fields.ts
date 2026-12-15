export type FieldAttrs = {
  name?: string;
  required?: boolean;
  min?: number;
  max?: number;
  maxLength?: number;
  step?: string;
};

/**
 * Standalone replacement for the Muse compile-time `actionFields` macro.
 * The UI always controls values through React state, so it only needs
 * harmless input attributes. Returning a proxy keeps every existing
 * `FIELDS.action.field` spread working without rewriting App.tsx.
 */
export function actionFields<T>(): {
  [K in keyof T]: Record<string, FieldAttrs>;
} {
  return new Proxy({} as any, {
    get(_target, action: string) {
      return new Proxy({} as Record<string, FieldAttrs>, {
        get(_t, field: string) {
          return { name: `${action}.${field}` };
        },
      });
    },
  });
}
