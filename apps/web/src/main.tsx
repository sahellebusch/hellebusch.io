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
import { Toaster } from "@house/ui/components/sonner";
import "@house/ui/styles/globals.css";
import "streamdown/styles.css";
import "./style.css";
import { Brand, Household } from "./view";
import {
  healthPaths,
  kitchenPaths,
  choresPaths,
  sections,
  useIdentity,
  workoutPaths,
} from "./view-model";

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
      ) : vm.setupFailed ? (
        <div>
          <p role="alert">
            Can’t reach the household server. Check your connection and try
            again.
          </p>
          <Button size="lg" type="button" onClick={vm.retrySetup}>
            Retry
          </Button>
        </div>
      ) : vm.needsSetup ? (
        <form
          method="post"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            const sean = String(form.get("sean"));
            const kelly = String(form.get("kelly"));
            if (
              sean !== String(form.get("seanConfirm")) ||
              kelly !== String(form.get("kellyConfirm"))
            ) {
              return;
            }
            void vm.configure({
              setupToken: String(form.get("setupToken")),
              sean,
              kelly,
            });
          }}
        >
          <p>Set the two household passwords. This happens once.</p>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="setupToken">Setup token</FieldLabel>
              <Input
                name="setupToken"
                id="setupToken"
                type="password"
                autoComplete="off"
                required
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="sean">Sean password</FieldLabel>
              <Input
                name="sean"
                id="sean"
                type="password"
                minLength={15}
                maxLength={256}
                autoComplete="new-password"
                required
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="seanConfirm">
                Confirm Sean password
              </FieldLabel>
              <Input
                name="seanConfirm"
                id="seanConfirm"
                type="password"
                minLength={15}
                maxLength={256}
                autoComplete="new-password"
                required
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="kelly">Kelly password</FieldLabel>
              <Input
                name="kelly"
                id="kelly"
                type="password"
                minLength={15}
                maxLength={256}
                autoComplete="new-password"
                required
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="kellyConfirm">
                Confirm Kelly password
              </FieldLabel>
              <Input
                name="kellyConfirm"
                id="kellyConfirm"
                type="password"
                minLength={15}
                maxLength={256}
                autoComplete="new-password"
                required
              />
            </Field>
            <Button size="lg" type="submit" disabled={vm.busy}>
              {vm.busy ? "Saving…" : "Save passwords"}
            </Button>
          </FieldGroup>
        </form>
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
const routes = [
  "/",
  "/chat",
  ...sections,
  ...healthPaths,
  ...workoutPaths,
  ...kitchenPaths,
  ...choresPaths,
].map((path) => createRoute({ getParentRoute: () => root, path }));
const router = createRouter({ routeTree: root.addChildren(routes) });
const client = new QueryClient({
  defaultOptions: { queries: { retry: false } },
});
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={client}>
    <RouterProvider router={router} />
    <Toaster position="top-center" duration={4000} />
  </QueryClientProvider>,
);
