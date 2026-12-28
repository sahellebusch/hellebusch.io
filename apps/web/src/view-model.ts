import { useEffect, useMemo, useRef, useState } from "react";
import { ORPCError } from "@orpc/client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import {
  reminderLabels,
  type Cycle,
  type Login,
  type RegimenKind,
  type Reply,
  type Settings,
} from "@house/contract";
import { healthKeys } from "./domains/health/model";
import { identity, repository } from "./model";

export const sections = ["reminders", "preferences"] as const;
export type Section = (typeof sections)[number];

export const promptTopics = ["schedules", "reminders", "preferences"] as const;
export type PromptTopic = (typeof promptTopics)[number];

export const headings: Record<PromptTopic, string> = {
  schedules: "Schedules & cycles",
  reminders: "Reminders",
  preferences: "Preferences",
};

export type HealthView =
  "today" | "calculator" | "history" | "cycles" | "streaks";

export const healthGroups: ReadonlyArray<{
  kind: RegimenKind;
  label: string;
  basePath: string;
  defaultPath: string;
  views: ReadonlyArray<{ view: HealthView; label: string; to: string }>;
}> = [
  {
    kind: "peptide",
    label: "Peptides",
    basePath: "/peptides",
    defaultPath: "/peptides/today",
    views: [
      { view: "today", label: "Today", to: "/peptides/today" },
      { view: "calculator", label: "Calculator", to: "/peptides/calculator" },
      { view: "history", label: "History", to: "/peptides/history" },
      { view: "cycles", label: "Cycles", to: "/peptides/cycles" },
      { view: "streaks", label: "Streaks", to: "/peptides/streaks" },
    ],
  },
  {
    kind: "supplement",
    label: "Supplements",
    basePath: "/supplements",
    defaultPath: "/supplements/today",
    views: [
      { view: "today", label: "Today", to: "/supplements/today" },
      { view: "history", label: "History", to: "/supplements/history" },
      { view: "cycles", label: "Cycles", to: "/supplements/cycles" },
      { view: "streaks", label: "Streaks", to: "/supplements/streaks" },
    ],
  },
];

export const healthPaths = healthGroups.flatMap((group) => [
  group.basePath,
  ...group.views.map((entry) => entry.to),
]);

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

function suggestions(data: Settings, cycles: readonly Cycle[]) {
  const first = cycles[0];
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
  const peptideCycles = useQuery({
    queryKey: healthKeys.cycles("peptide", sessionKey),
    queryFn: () => repo.listCycles({ kind: "peptide" }),
  });
  const [chats, setChats] = useState<Chat[]>([]);
  const [latestPreview, setLatestPreview] = useState<string>();
  const [active, setActive] = useState("");
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [menu, setMenu] = useState(false);
  const [ideas, setIdeas] = useState(false);
  const [healthOpen, setHealthOpen] = useState(true);
  const input = useRef<HTMLTextAreaElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const path = useRouterState({ select: (state) => state.location.pathname });
  const section = sections.find((name) => path === `/${name}`);
  const regimen = useMemo(() => {
    for (const group of healthGroups) {
      if (path === group.basePath) {
        return { kind: group.kind, view: "today" as const };
      }
      const match = group.views.find((entry) => entry.to === path);
      if (match) return { kind: group.kind, view: match.view };
    }
    return undefined;
  }, [path]);
  const activeHealthKind = regimen?.kind;
  useEffect(() => {
    if (activeHealthKind) setHealthOpen(true);
  }, [activeHealthKind]);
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
    onSuccess: (res, { id }) => {
      void cache.invalidateQueries({ queryKey: ["settings"] });
      void cache.invalidateQueries({ queryKey: ["health"] });
      finish(
        id,
        res.committed ? "Change saved" : "Cancelled · No changes made",
      );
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
  function healthPathFor(kind: RegimenKind, preferredView?: HealthView) {
    const group = healthGroups.find((item) => item.kind === kind)!;
    if (preferredView) {
      const match = group.views.find((entry) => entry.view === preferredView);
      if (match) return match.to;
    }
    return group.defaultPath;
  }
  function openHealthView(kind: RegimenKind, view: HealthView) {
    setError("");
    void navigate({ to: healthPathFor(kind, view) });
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
    regimen,
    healthOpen,
    setHealthOpen,
    healthPathFor,
    openHealthView,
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
    examples: settings.data
      ? suggestions(settings.data, peptideCycles.data?.items ?? [])
      : undefined,
    latestPreview,
  };
}
export type HouseholdVm = ReturnType<typeof useHousehold>;
