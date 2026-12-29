import { useEffect, useMemo, useRef, useState } from "react";
import { ORPCError } from "@orpc/client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import {
  CHAT_MESSAGE_MAX,
  type Cycle,
  type Login,
  type RegimenKind,
  type ChatActivity,
  type ChatTranscriptTurn,
  type Reply,
  type Settings,
} from "@house/contract";
import { healthKeys } from "./domains/health/model";
import { identity, repository } from "./model";

export const sections = ["preferences"] as const;
export type Section = (typeof sections)[number];

export const promptTopics = ["schedules", "preferences"] as const;
export type PromptTopic = (typeof promptTopics)[number];

export const headings: Record<PromptTopic, string> = {
  schedules: "Schedules & cycles",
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
      { view: "cycles", label: "Manage", to: "/peptides/cycles" },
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
      { view: "cycles", label: "Manage", to: "/supplements/cycles" },
      { view: "streaks", label: "Streaks", to: "/supplements/streaks" },
    ],
  },
];

export const healthPaths = [
  "/today",
  ...healthGroups.flatMap((group) => [
    group.basePath,
    ...group.views.map((entry) => entry.to),
  ]),
];

export const workoutViews = [
  { view: "today", label: "Today", to: "/workouts/today" },
  { view: "routines", label: "Routines", to: "/workouts/routines" },
  { view: "exercises", label: "Library", to: "/workouts/exercises" },
  { view: "history", label: "History", to: "/workouts/history" },
  { view: "week", label: "Week", to: "/workouts/week" },
] as const;

export const workoutPaths = [
  "/workouts",
  ...workoutViews.map((entry) => entry.to),
  "/workouts/start/$routineId",
  "/workouts/suggestion/$id",
  "/workouts/session/$id",
  "/workouts/session/$id/recap",
];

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
      location.replace(location.pathname === "/today" ? "/today" : "/");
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

export type ToolStep = Extract<ChatActivity, { type: "tool" }>;
export type TurnActivity = {
  thinking: string;
  tools: ToolStep[];
};
type Turn = ChatTranscriptTurn;
export type LiveTurn = TurnActivity & { question: string; text: string };

function suggestions(data: Settings, cycles: readonly Cycle[]) {
  const first = cycles[0];
  const name = first?.name ?? "Morning";
  const time = first?.times[0] === "07:30" ? "8 am" : "7:30 am";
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
  const conversations = useQuery({
    queryKey: ["chats", sessionKey],
    queryFn: () => repo.listConversations({}),
  });
  const [turns, setTurns] = useState<Turn[]>([]);
  const [latestPreview, setLatestPreview] = useState<string>();
  const [active, setActive] = useState("");
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [menu, setMenu] = useState(false);
  const [ideas, setIdeas] = useState(false);
  const [healthOpen, setHealthOpen] = useState(true);
  const [workoutOpen, setWorkoutOpen] = useState(true);
  const input = useRef<HTMLTextAreaElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const path = useRouterState({ select: (state) => state.location.pathname });
  const section = sections.find((name) => path === `/${name}`);
  const todayBoard = path === "/today";
  const workoutBoard = path === "/workouts" || path.startsWith("/workouts/");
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
  useEffect(() => {
    if (workoutBoard) setWorkoutOpen(true);
  }, [workoutBoard]);
  const navigate = useNavigate();
  const [live, setLive] = useState<LiveTurn | null>(null);
  const [sending, setSending] = useState(false);
  const decide = useMutation({
    mutationFn: (request: { id: string; confirm: boolean }) =>
      repo.decide(request),
    onSuccess: (res, { id }) => {
      void cache.invalidateQueries({ queryKey: ["settings"] });
      void cache.invalidateQueries({ queryKey: ["health"] });
      void cache.invalidateQueries({ queryKey: ["workout"] });
      finish(
        id,
        res.committed ? "Change saved" : "Cancelled · No changes made",
      );
      void cache.invalidateQueries({ queryKey: ["chats", sessionKey] });
    },
    onError: (_, request) => {
      finish(
        request.id,
        "Preview unavailable. Check your settings and try again.",
      );
      void settings.refetch();
      void cache.invalidateQueries({ queryKey: ["chats", sessionKey] });
    },
  });
  function finish(id: string, outcome: string) {
    setTurns((prev) =>
      prev.map((turn) =>
        turn.preview?.id === id ? { ...turn, outcome } : turn,
      ),
    );
  }
  const busy = sending || decide.isPending;
  useEffect(() => {
    void [active, turns, busy, section, ideas, live];
    bottom.current?.scrollIntoView({ block: "end" });
  }, [active, turns, busy, section, ideas, live]);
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
    if (!id) setTurns([]);
    else {
      void repo
        .getConversation({ id })
        .then((conversation) => {
          setActive(conversation.id);
          setTurns(conversation.turns);
        })
        .catch(() => {
          setActive("");
          setTurns([]);
          setError("Couldn’t open that chat. Try again.");
        });
    }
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
    const message = value.trim();
    if (!message || busy) return;
    if (message.length > CHAT_MESSAGE_MAX) {
      setError("Keep the message under 10,000 characters.");
      return;
    }
    setError("");
    setDraft("");
    setIdeas(false);
    void sendMessage(message);
  }
  async function sendMessage(message: string) {
    setSending(true);
    setLive({ question: message, thinking: "", tools: [], text: "" });
    try {
      const events = await repo.stream({
        message,
        ...(active ? { conversationId: active } : {}),
      });
      let reply: Reply | undefined;
      let activity: TurnActivity = { thinking: "", tools: [] };
      for await (const event of events) {
        if (event.type === "thinking") {
          activity = { ...activity, thinking: activity.thinking + event.delta };
          setLive((current) =>
            current
              ? { ...current, thinking: current.thinking + event.delta }
              : current,
          );
        } else if (event.type === "tool") {
          activity = {
            ...activity,
            tools: upsertTool(activity.tools, event),
          };
          setLive((current) =>
            current
              ? { ...current, tools: upsertTool(current.tools, event) }
              : current,
          );
        } else if (event.type === "text") {
          setLive((current) =>
            current
              ? { ...current, text: current.text + event.delta }
              : current,
          );
        } else if (event.type === "reply") {
          reply = event.reply;
        }
      }
      if (!reply) throw new Error("missing reply");
      setTurns((prev) => [
        ...prev,
        {
          id: reply.turnId,
          question: message,
          text: reply.text,
          ...(reply.preview ? { preview: reply.preview } : {}),
          ...(reply.settings ? { settings: reply.settings } : {}),
          ...(reply.sources ? { sources: reply.sources } : {}),
          ...(activity.thinking || activity.tools.length ? { activity } : {}),
        },
      ]);
      if (reply.preview) setLatestPreview(reply.preview.id);
      setActive(reply.conversationId);
      void cache.invalidateQueries({ queryKey: ["chats", sessionKey] });
      if (reply.settings) cache.setQueryData(queryKey, reply.settings);
    } catch {
      setDraft(message);
      setError("Couldn’t send. Check your connection and try again.");
    } finally {
      setLive(null);
      setSending(false);
    }
  }
  async function renameChat(id: string, title: string) {
    const next = title.trim();
    if (!next) {
      setError("Enter a chat name.");
      return false;
    }
    try {
      await repo.renameConversation({ id, title: next });
      await cache.invalidateQueries({ queryKey: ["chats", sessionKey] });
      setError("");
      return true;
    } catch {
      setError("Couldn’t rename that chat. Try again.");
      return false;
    }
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
    todayBoard,
    workoutBoard,
    regimen,
    healthOpen,
    setHealthOpen,
    workoutOpen,
    setWorkoutOpen,
    healthPathFor,
    openHealthView,
    chats: conversations.data?.items ?? [],
    turns,
    active,
    go,
    renameChat,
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
    pending: live?.question ?? null,
    live,
    examples: settings.data
      ? suggestions(settings.data, peptideCycles.data?.items ?? [])
      : undefined,
    latestPreview,
  };
}
function upsertTool(tools: ToolStep[], step: ToolStep) {
  const index = tools.findIndex((tool) => tool.id === step.id);
  if (index === -1) return [...tools, step];
  return tools.map((tool, current) => (current === index ? step : tool));
}
export type HouseholdVm = ReturnType<typeof useHousehold>;
