import { useEffect, useMemo, useRef, useState } from "react";
import { ORPCError } from "@orpc/client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import {
  CHAT_IMAGE_MAX,
  CHAT_MESSAGE_MAX,
  type Login,
  type RegimenKind,
  type ChatActivity,
  type ChatImage,
  type ChatTranscriptTurn,
  type Reply,
} from "@house/contract";
import { identity, repository } from "./model";

export const sections = ["preferences"] as const;
export type Section = (typeof sections)[number];

export const headings: Record<Section, string> = {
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

export type WorkoutView = "overview" | "routines" | "library";

export const workoutViews = [
  { view: "overview", label: "Overview", to: "/workouts" },
  { view: "routines", label: "Routines", to: "/workouts/routines" },
  { view: "library", label: "Library", to: "/workouts/exercises" },
] as const;

export const kitchenPaths = [
  "/kitchen",
  "/kitchen/add",
  "/kitchen/recipes/$recipeId",
  "/kitchen/recipes/$recipeId/edit",
];

export const choresPaths = [
  "/chores",
  "/chores/new",
  "/chores/$choreId/edit",
  "/todos",
  "/todos/$todoId/edit",
];

export const workoutPaths = [
  "/workouts/today",
  "/workouts/week",
  "/workouts/history",
  ...workoutViews.map((entry) => entry.to),
  "/workouts/routines/new",
  "/workouts/routines/$routineId/edit",
  "/workouts/start/$routineId",
  "/workouts/session/$id",
  "/workouts/session/$id/recap",
];

export function workoutViewFromPath(path: string): WorkoutView | undefined {
  if (path === "/workouts/routines" || path.startsWith("/workouts/routines/")) {
    return "routines";
  }
  if (path === "/workouts/exercises") return "library";
  if (
    path === "/workouts" ||
    path === "/workouts/today" ||
    path === "/workouts/week" ||
    path === "/workouts/history"
  ) {
    return "overview";
  }
  return undefined;
}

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

export type ToolStep = Extract<ChatActivity, { type: "tool" }>;
export type TurnActivity = {
  thinking: string;
  tools: ToolStep[];
};
type Turn = ChatTranscriptTurn;
export type LiveTurn = TurnActivity & {
  question: string;
  images?: ChatImage[];
  text: string;
};

export function useHousehold(sessionKey: string) {
  const repo = useMemo(() => repository(sessionKey), [sessionKey]);
  const cache = useQueryClient();
  const queryKey = ["settings", sessionKey];
  const settings = useQuery({ queryKey, queryFn: () => repo.getSettings({}) });
  const conversations = useQuery({
    queryKey: ["chats", sessionKey],
    queryFn: () => repo.listConversations({}),
  });
  const [turns, setTurns] = useState<Turn[]>([]);
  const [latestPreview, setLatestPreview] = useState<string>();
  const [active, setActive] = useState("");
  const [draft, setDraft] = useState("");
  const [images, setImages] = useState<ChatImage[]>([]);
  const [error, setError] = useState("");
  const [menu, setMenu] = useState(false);
  const [wellnessOpen, setWellnessOpen] = useState(true);
  const input = useRef<HTMLTextAreaElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const path = useRouterState({ select: (state) => state.location.pathname });
  const section = sections.find((name) => path === `/${name}`);
  const todayBoard = path === "/" || path === "/today";
  const chatBoard = path === "/chat";
  const workoutBoard = path === "/workouts" || path.startsWith("/workouts/");
  const kitchenBoard = path === "/kitchen" || path.startsWith("/kitchen/");
  const choresBoard = path === "/chores" || path.startsWith("/chores/");
  const todosBoard = path === "/todos" || path.startsWith("/todos/");
  const workoutView = workoutViewFromPath(path);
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
    if (activeHealthKind || workoutBoard) setWellnessOpen(true);
  }, [activeHealthKind, workoutBoard]);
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
      void cache.invalidateQueries({ queryKey: ["kitchen"] });
      void cache.invalidateQueries({ queryKey: ["chores"] });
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
    void [active, turns, busy, section, live];
    bottom.current?.scrollIntoView({ block: "end" });
  }, [active, turns, busy, section, live]);
  useEffect(() => {
    if (!menu) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMenu(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [menu]);
  function go(id: string) {
    setMenu(false);
    setError("");
    setActive(id);
    setDraft("");
    setImages([]);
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
    void navigate({ to: "/chat" }).then(() => input.current?.focus());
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
  function openWorkoutView(view: WorkoutView) {
    setError("");
    const match = workoutViews.find((entry) => entry.view === view);
    void navigate({ to: match?.to ?? "/workouts" });
  }
  function addImages(next: ChatImage[]) {
    setImages((current) => [...current, ...next].slice(0, CHAT_IMAGE_MAX));
    setError("");
  }
  function removeImage(index: number) {
    setImages((current) =>
      current.filter((_, currentIndex) => currentIndex !== index),
    );
  }
  function ask(value: string) {
    const message = value.trim();
    if ((!message && images.length === 0) || busy) return;
    if (message.length > CHAT_MESSAGE_MAX) {
      setError("Keep the message under 10,000 characters.");
      return;
    }
    const attached = images;
    setError("");
    setDraft("");
    setImages([]);
    void sendMessage(message, attached);
  }
  async function sendMessage(message: string, attached: ChatImage[]) {
    setSending(true);
    setLive({
      question: message,
      ...(attached.length ? { images: attached } : {}),
      thinking: "",
      tools: [],
      text: "",
    });
    try {
      const events = await repo.stream({
        message,
        ...(attached.length ? { images: attached } : {}),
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
          ...(attached.length ? { images: attached } : {}),
          text: reply.text,
          ...(reply.preview ? { preview: reply.preview } : {}),
          ...(reply.settings ? { settings: reply.settings } : {}),
          ...(reply.recipes ? { recipes: reply.recipes } : {}),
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
      setImages(attached);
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
    chatBoard,
    workoutBoard,
    kitchenBoard,
    choresBoard,
    todosBoard,
    workoutView,
    regimen,
    wellnessOpen,
    setWellnessOpen,
    healthPathFor,
    openHealthView,
    openWorkoutView,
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
    draft,
    setDraft,
    images,
    addImages,
    removeImage,
    setError,
    error,
    pending: live?.question ?? null,
    live,
    latestPreview,
  };
}
function upsertTool(tools: ToolStep[], step: ToolStep) {
  const index = tools.findIndex((tool) => tool.id === step.id);
  if (index === -1) return [...tools, step];
  return tools.map((tool, current) => (current === index ? step : tool));
}
export type HouseholdVm = ReturnType<typeof useHousehold>;
