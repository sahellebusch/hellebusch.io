import { createORPCClient } from "@orpc/client";
import type { ContractRouterClient } from "@orpc/contract";
import { OpenAPILink } from "@orpc/openapi-client/fetch";
import { contract } from "@house/contract";

export function repository(
  sessionKey?: string,
): ContractRouterClient<typeof contract> {
  const link = new OpenAPILink(contract, {
    url: location.origin,
    headers: () => (sessionKey ? { "X-Session-Key": sessionKey } : {}),
    fetch: async (request) => {
      const response = await fetch(request, { cache: "no-store" });
      if (sessionKey && response.status === 401) location.reload();
      return response;
    },
  });
  return createORPCClient(link);
}
export const identity = repository();
