import type { ORPCModuleConfig } from "@orpc/nest";
import { ORPCError } from "@orpc/nest";

export interface DomainErrorOptions {
  readonly cause?: unknown;
  readonly metadata?: Record<string, unknown>;
}

export abstract class BaseDomainError extends Error {
  abstract readonly code: string;
  readonly metadata?: Record<string, unknown>;

  constructor(message: string, options?: DomainErrorOptions) {
    super(
      message,
      options?.cause !== undefined ? { cause: options.cause } : undefined,
    );
    this.name = new.target.name;
    this.metadata = options?.metadata;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class ValidationError extends BaseDomainError {
  readonly code: string = "validation_error";
}

export class DomainInvariantViolationError extends BaseDomainError {
  readonly code: string = "domain_invariant_violation";
}

export class EntityNotFoundError extends BaseDomainError {
  readonly code: string = "entity_not_found";
}

export class UnauthorizedDomainError extends BaseDomainError {
  readonly code: string = "unauthorized";
}

export class ForbiddenOperationError extends BaseDomainError {
  readonly code: string = "forbidden_operation";
}

export class ResourceConflictError extends BaseDomainError {
  readonly code: string = "resource_conflict";
}

export class RateLimitExceededError extends BaseDomainError {
  readonly code: string = "rate_limit_exceeded";
}

export class ExternalServiceError extends BaseDomainError {
  readonly code: string = "external_service_error";
}

export function toOrpcError(
  error: BaseDomainError,
): ORPCError<string, unknown> {
  if (error instanceof UnauthorizedDomainError) {
    return new ORPCError("UNAUTHORIZED", { message: error.message });
  }
  if (error instanceof ForbiddenOperationError) {
    return new ORPCError("FORBIDDEN", { message: error.message });
  }
  if (error instanceof EntityNotFoundError) {
    return new ORPCError("NOT_FOUND", { message: error.message });
  }
  if (error instanceof ResourceConflictError) {
    return new ORPCError("CONFLICT", { message: error.message });
  }
  if (error instanceof RateLimitExceededError) {
    return new ORPCError("TOO_MANY_REQUESTS", { message: error.message });
  }
  if (
    error instanceof ValidationError ||
    error instanceof DomainInvariantViolationError
  ) {
    return new ORPCError("BAD_REQUEST", { message: error.message });
  }
  return new ORPCError("INTERNAL_SERVER_ERROR", { message: error.message });
}

export const orpcDomainErrorInterceptor: NonNullable<
  ORPCModuleConfig["interceptors"]
>[number] = async ({ next }) => {
  try {
    return await next();
  } catch (error) {
    if (error instanceof BaseDomainError) {
      throw toOrpcError(error);
    }
    throw error;
  }
};
