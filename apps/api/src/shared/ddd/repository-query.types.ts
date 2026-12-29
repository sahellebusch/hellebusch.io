export type OneOf<T extends Record<string, unknown>> = {
  [K in keyof T]: Required<Pick<T, K>> &
    Partial<Record<Exclude<keyof T, K>, never>>;
}[keyof T];

export type Where<TFields extends Record<string, unknown>> = {
  readonly [K in keyof TFields]?: TFields[K];
};

export type WhereUnique<TMap extends Record<string, unknown>> = OneOf<TMap>;

export type AtLeastOne<T extends Record<string, unknown>> = {
  [K in keyof T]-?: Required<Pick<T, K>> & Partial<Omit<T, K>>;
}[keyof T];

export type Comparison<T> = AtLeastOne<{
  readonly eq?: T;
  readonly lte?: T;
  readonly lt?: T;
  readonly gte?: T;
  readonly gt?: T;
}>;

export type NonEmptyWhere<TFields extends Record<string, unknown>> = AtLeastOne<
  Where<TFields>
>;

export type DeleteOptions<TWhere> = {
  readonly where: TWhere;
};
