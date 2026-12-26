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

interface GoogleButton {
  initialize(options: {
    client_id: string;
    nonce: string;
    callback: (result: { credential: string }) => void;
  }): void;
  renderButton(root: HTMLElement, options: object): void;
}
declare global {
  interface Window {
    google?: { accounts: { id: GoogleButton } };
  }
}

export function renderGoogle(
  root: HTMLElement,
  clientId: string,
  nonce: string,
  submit: (token: string) => void,
  onError: () => void,
) {
  const script = document.createElement("script");
  script.src = "https://accounts.google.com/gsi/client";
  script.async = true;
  script.onload = () => {
    const google = window.google?.accounts.id;
    if (!google) return onError();
    google.initialize({
      client_id: clientId,
      nonce,
      callback: (result) => submit(result.credential),
    });
    google.renderButton(root, {
      size: "large",
      type: "standard",
      theme: "outline",
    });
  };
  script.onerror = onError;
  document.head.appendChild(script);
  return () => script.remove();
}
