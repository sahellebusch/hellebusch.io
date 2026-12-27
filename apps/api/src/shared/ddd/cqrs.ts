declare const RESULT_BRAND: unique symbol;

export abstract class Command<TResult> {
  declare readonly [RESULT_BRAND]: TResult;
}

export abstract class Query<TResult> {
  declare readonly [RESULT_BRAND]: TResult;
}
