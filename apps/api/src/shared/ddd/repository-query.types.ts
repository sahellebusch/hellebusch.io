export type OneOf<T extends Record<string, unknown>> = {
  [K in keyof T]: Required<Pick<T, K>> &
    Partial<Record<Exclude<keyof T, K>, never>>;
}[keyof T];

export type Where<TFields extends Record<string, unknown>> = {
  readonly [K in keyof TFields]?: TFields[K];
};

export type WhereUnique<TMap extends Record<string, unknown>> = OneOf<TMap>;
