import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { Button } from "@house/ui/components/button";
import { Field, FieldGroup, FieldLabel } from "@house/ui/components/field";
import { Input } from "@house/ui/components/input";
import "@house/ui/styles/globals.css";
import "./style.css";
import { Brand, Household } from "./view";
import { sections, useIdentity } from "./view-model";

function Gate() {
  const vm = useIdentity();
  if (vm.sessionKey)
    return <Household key={vm.sessionKey} sessionKey={vm.sessionKey} />;
  return (
    <main className="gate">
      <Brand />
      <img className="valley" src="/valley.svg" alt="" />
      <h1>Welcome home</h1>
      {vm.checking ? (
        <p>Checking your session…</p>
      ) : (
        <form
          method="post"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            void vm.login({
              username: String(form.get("username")),
              password: String(form.get("password")),
            });
          }}
        >
          <p>Sign in to your household.</p>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="username">Username</FieldLabel>
              <Input
                name="username"
                id="username"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={48}
                autoComplete="username"
                required
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="password">Password</FieldLabel>
              <Input
                name="password"
                id="password"
                type="password"
                maxLength={256}
                autoComplete="current-password"
                required
              />
            </Field>
            <Button size="lg" type="submit" disabled={vm.busy}>
              {vm.busy ? "Signing in…" : "Sign in"}
            </Button>
          </FieldGroup>
        </form>
      )}
      {vm.error && <p role="alert">{vm.error}</p>}
    </main>
  );
}

const root = createRootRoute({ component: Gate });
const routes = ["/", ...sections].map((path) =>
  createRoute({ getParentRoute: () => root, path }),
);
const router = createRouter({ routeTree: root.addChildren(routes) });
const client = new QueryClient({
  defaultOptions: { queries: { retry: false } },
});
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={client}>
    <RouterProvider router={router} />
  </QueryClientProvider>,
);
