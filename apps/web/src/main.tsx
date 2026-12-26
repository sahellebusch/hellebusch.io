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
      {vm.challenge?.demo ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            void vm.login({
              email: String(form.get("email")),
              password: String(form.get("password")),
            });
          }}
        >
          <p>Local demo · Synthetic accounts only</p>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="email">Email</FieldLabel>
              <Input
                name="email"
                id="email"
                type="email"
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
                autoComplete="current-password"
                required
              />
            </Field>
            <Button size="lg" type="submit" disabled={vm.busy}>
              {vm.busy ? "Signing in…" : "Sign in"}
            </Button>
          </FieldGroup>
        </form>
      ) : vm.challenge ? (
        <>
          <p>Sign in with your household Google account.</p>
          <div ref={vm.googleRef} />
        </>
      ) : (
        !vm.error && <p>Checking your session…</p>
      )}
      {vm.error && (
        <>
          <p role="alert">{vm.error}</p>
          <Button variant="outline" onClick={() => location.reload()}>
            Retry
          </Button>
        </>
      )}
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
