import { useEffect, useMemo, useRef, useState } from "react";
import { ORPCError } from "@orpc/client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import {
  reminderLabels,
  type Login,
  type Reply,
  type Settings,
} from "@house/contract";
import { identity, repository } from "./model";

export const sections = ["schedules", "reminders", "preferences"] as const;
export type Section = (typeof sections)[number];
export const headings = {
  schedules: "Schedules & cycles",
  reminders: "Reminders",
  preferences: "Preferences",
};

export function useIdentity() {
  const setup = useQuery({
    queryKey: ["setup"],
    queryFn: () => identity.setupStatus({}),
    retry: false,
  });
  const session = useQuery({
    queryKey: ["session"],
    queryFn: () => identity.me({}),
    retry: false,
    refetchInterval: 60_000,
    enabled: setup.data?.ready === true,
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function login(input: Login) {
    setBusy(true);
    setError("");
    try {
      await identity.login(input);
      location.replace("/");
    } catch (e) {
      if (e instanceof ORPCError && e.status === 429)
        setError("Too many attempts. Try again in a minute.");
      else if (e instanceof ORPCError && (e.status === 401 || e.status === 400))
        setError("Check your username and password and try again.");
      else setError("Can’t reach the household server. Please try again.");
      setBusy(false);
    }
  }
  async function configure(input: {
    setupToken: string;
    sean: string;
    kelly: string;
  }) {
    setBusy(true);
    setError("");
    try {
      await identity.setup(input);
      location.replace("/");
    } catch (e) {
      if (e instanceof ORPCError && e.status === 429)
        setError("Too many attempts. Try again in a minute.");
      else if (e instanceof ORPCError && e.status === 400)
        setError("Use two different passwords of 15–256 characters.");
      else setError("Setup was refused. Check the setup token and try again.");
      setBusy(false);
    }
  }
  return {
    sessionKey: session.isSuccess ? session.data.sessionKey : undefined,
    checking:
      setup.isPending || (setup.data?.ready === true && session.isPending),
    setupFailed: setup.isError,
    retrySetup: () => {
      setError("");
      void setup.refetch();
    },
    needsSetup: setup.data?.ready === false,
    busy,
    login,
    configure,
    error,
  };
}

type Turn = Reply & { id: string; question: string; outcome?: string };
type Chat = { id: string; turns: Turn[] };
function suggestions(data: Settings) {
  const first = data.cycles[0];
  const name = first?.name ?? "Morning";
  const time = first?.times[0] === "07:30" ? "8 am" : "7:30 am";
  const rules = data.reminders;
  const prefs = data.preferences;
  return {
    schedules: [
      first ? `Move ${name} to ${time}` : `Schedule Morning daily at ${time}`,
      `Schedule ${name} on Mon, Wed, Fri at 8 am`,
      `Set ${name} to 5 days on, 2 days off${first ? "" : " at 8 am"}`,
      `Schedule Evening every 2 days at 6 pm`,
      `Schedule ${name} daily at 8 am and 5 pm`,
      ...(first ? [`Set ${name} to continuous`] : []),
      ...(first ? [`End schedule ${name}`] : []),
    ],
    reminders: (
      ["doseMissed", "doseDue", "cycleEnding", "cycleOff"] as const
    ).map(
      (key) =>
        `Turn ${rules[key] ? "off" : "on"} ${reminderLabels[key].toLowerCase()} reminders`,
    ),
    preferences: [
      `Use a ${prefs.clock === "12h" ? "24" : "12"}-hour clock`,
      `Set my time zone to ${prefs.timeZone === "America/Boise" ? "America/Chicago" : "America/Boise"}`,
      `Call me ${prefs.displayName}`,
    ],
  };
}

export function useHousehold(sessionKey: string) {
  const repo = useMemo(() => repository(sessionKey), [sessionKey]);
  const cache = useQueryClient();
  const queryKey = ["settings", sessionKey];
  const settings = useQuery({ queryKey, queryFn: () => repo.getSettings({}) });
  const [chats, setChats] = useState<Chat[]>([]);
  const [latestPreview, setLatestPreview] = useState<string>();
  const [active, setActive] = useState("");
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [menu, setMenu] = useState(false);
  const [ideas, setIdeas] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const path = useRouterState({ select: (state) => state.location.pathname });
  const section = sections.find((name) => path === `/${name}`);
  const peptide = path.startsWith("/peptides/")
    ? path.slice("/peptides/".length)
    : undefined;
  const navigate = useNavigate();
  const turns = chats.find((c) => c.id === active)?.turns ?? [];
  const send = useMutation({
    mutationFn: (message: string) =>
      repo.send({
        message,
        history: turns
          .flatMap((turn) => [
            { role: "user" as const, text: turn.question },
            { role: "assistant" as const, text: turn.outcome ?? turn.text },
          ])
          .slice(-20),
      }),
    onSuccess: (reply, question) => {
      const id = active || crypto.randomUUID();
      const next = {
        id,
        turns: [...turns, { id: crypto.randomUUID(), question, ...reply }],
      };
      if (reply.preview) setLatestPreview(reply.preview.id);
      setChats((prev) =>
        [next, ...prev.filter((c) => c.id !== id)].slice(0, 10),
      );
      setActive(id);
      if (reply.settings) cache.setQueryData(queryKey, reply.settings);
    },
    onError: (_, message) => {
      setDraft(message);
      setError("Couldn’t send. Check your connection and try again.");
    },
  });
  const decide = useMutation({
    mutationFn: (request: { id: string; confirm: boolean }) =>
      repo.decide(request),
    onSuccess: (data, { id, confirm }) => {
      cache.setQueryData(queryKey, data);
      finish(id, confirm ? "Change saved" : "Cancelled · No changes made");
    },
    onError: (_, request) => {
      finish(
        request.id,
        "Preview unavailable. Check your settings and try again.",
      );
      void settings.refetch();
    },
  });
  function finish(id: string, outcome: string) {
    setChats((prev) =>
      prev.map((c) => ({
        ...c,
        turns: c.turns.map((t) =>
          t.preview?.id === id ? { ...t, outcome } : t,
        ),
      })),
    );
  }
  const busy = send.isPending || decide.isPending;
  useEffect(() => {
    void [active, chats, busy, section, ideas];
    bottom.current?.scrollIntoView({ block: "end" });
  }, [active, chats, busy, section, ideas]);
  useEffect(() => {
    if (!menu && !ideas) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMenu(false);
        setIdeas(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [menu, ideas]);
  function go(id: string, example = "") {
    setMenu(false);
    setIdeas(false);
    setError("");
    setActive(id);
    setDraft(example);
    void navigate({ to: "/" }).then(() => input.current?.focus());
  }
  function ask(value: string) {
    if (!value.trim() || busy) return;
    setError("");
    setDraft("");
    setIdeas(false);
    send.mutate(value.trim());
  }
  async function logout() {
    try {
      await repo.logout({});
      cache.clear();
      location.replace("/");
    } catch {
      setMenu(false);
      setError("Sign-out failed. Reconnect and try again.");
    }
  }
  return {
    busy,
    settings,
    section,
    peptide,
    chats,
    turns,
    active,
    go,
    ask,
    decide,
    logout,
    bottom,
    input,
    menu,
    setMenu,
    ideas,
    setIdeas,
    draft,
    setDraft,
    error,
    pending: send.isPending ? send.variables : null,
    examples: settings.data ? suggestions(settings.data) : undefined,
    latestPreview,
  };
}
export type HouseholdVm = ReturnType<typeof useHousehold>;
