import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowUpRight,
  Calculator,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronRight,
  Clock3,
  Dumbbell,
  Flame,
  FlaskConical,
  History,
  LogOut,
  Menu,
  MessageCircle,
  CookingPot,
  ListChecks,
  CircleCheck,
  Pencil,
  Pill,
  CircleAlert,
  Globe,
  LoaderCircle,
  Search,
  Wrench,
  Plus,
  SlidersHorizontal,
  Sun,
  X,
} from "lucide-react";
import type {
  ChatTranscriptTurn,
  RegimenKind,
  Reply,
  Settings,
} from "@house/contract";
import { Badge } from "@house/ui/components/badge";
import { Bubble, BubbleContent } from "@house/ui/components/bubble";
import { Button } from "@house/ui/components/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@house/ui/components/collapsible";
import {
  Message,
  MessageAvatar,
  MessageContent,
} from "@house/ui/components/message";
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@house/ui/components/trace";
import { Input } from "@house/ui/components/input";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@house/ui/components/tabs";
import { cn } from "@house/ui/lib/utils";
import { ChatComposer } from "./chat-composer";
import { ImageThumbs } from "./image-thumbs";
import { ChatMarkdown } from "./chat-markdown";
import { presentReply, sourceLabel } from "./chat-reply";
import { repository } from "./model";
import {
  currentPushEndpoint,
  disablePushNotifications,
  enablePushNotifications,
  notificationsSupported,
  registerPushWorker,
} from "./notifications";
import { CalculatorView } from "./domains/health/peptides/calculator";
import { CyclesView } from "./domains/health/view/cycles";
import { HistoryView } from "./domains/health/view/history";
import { StreaksView } from "./domains/health/view/streaks";
import { TodayView } from "./domains/health/view/today";
import { HouseholdToday } from "./domains/today/view";
import { WorkoutWorkspace } from "./domains/workout/view/workspace";
import { KitchenWorkspace } from "./domains/kitchen/view/workspace";
import { ChoresWorkspace } from "./domains/chores/view/workspace";
import { RecipeCard } from "./domains/kitchen/view/recipe-card";
import {
  headings,
  healthGroups,
  sections,
  useHousehold,
  type HealthView,
  type HouseholdVm,
  type Section,
  type ToolStep,
  type TurnActivity,
} from "./view-model";

const icons: Record<Section, typeof CalendarDays> = {
  preferences: SlidersHorizontal,
};

const healthObjectIcons: Record<RegimenKind, typeof FlaskConical> = {
  peptide: FlaskConical,
  supplement: Pill,
};

const healthViewIcons: Record<HealthView, typeof Sun> = {
  today: Sun,
  calculator: Calculator,
  history: History,
  cycles: CalendarDays,
  streaks: Flame,
};

export function Brand() {
  return (
    <div className="brand">
      <span className="brand-mark">
        <img src="/sprig.svg" alt="" />
      </span>
      Hellebusch
    </div>
  );
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
  }
  return name.charAt(0).toUpperCase();
}

function firstName(name: string) {
  return name.trim().split(/\s+/)[0] || name;
}

function SidebarDomain({
  label,
  open,
  onOpenChange,
  children,
}: {
  label: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}) {
  return (
    <Collapsible
      open={open}
      onOpenChange={onOpenChange}
      render={<nav aria-label={label} />}
    >
      <CollapsibleTrigger className="nav-toggle">
        <span>{label}</span>
        <ChevronDown />
      </CollapsibleTrigger>
      <CollapsibleContent className="nav-items">{children}</CollapsibleContent>
    </Collapsible>
  );
}

function ChatListItem({
  chat,
  current,
  busy,
  onOpen,
  onRename,
}: {
  chat: { id: string; title: string };
  current: boolean;
  busy: boolean;
  onOpen: () => void;
  onRename: (title: string) => Promise<boolean>;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(chat.title);
  const input = useRef<HTMLInputElement>(null);
  const skipBlurSave = useRef(false);

  useEffect(() => {
    if (!editing) setDraft(chat.title);
  }, [chat.title, editing]);

  useEffect(() => {
    if (editing) input.current?.focus();
  }, [editing]);

  async function save() {
    if (draft.trim() === chat.title) {
      setEditing(false);
      return;
    }
    const saved = await onRename(draft);
    if (saved) setEditing(false);
  }

  if (editing) {
    return (
      <form
        className="recent-row"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <Input
          ref={input}
          value={draft}
          maxLength={500}
          aria-label={`Rename ${chat.title}`}
          disabled={busy}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              skipBlurSave.current = true;
              setDraft(chat.title);
              setEditing(false);
            }
          }}
          onBlur={() => {
            if (skipBlurSave.current) {
              skipBlurSave.current = false;
              return;
            }
            void save();
          }}
        />
      </form>
    );
  }

  return (
    <div className="recent-row">
      <button
        type="button"
        aria-current={current}
        disabled={busy}
        onClick={onOpen}
      >
        <MessageCircle />
        <span className="truncate">{chat.title}</span>
      </button>
      <button
        type="button"
        className="recent-rename"
        aria-label={`Rename ${chat.title}`}
        disabled={busy}
        onClick={() => {
          setDraft(chat.title);
          setEditing(true);
        }}
      >
        <Pencil />
      </button>
    </div>
  );
}

function Sidebar({ vm, data }: { vm: HouseholdVm; data: Settings }) {
  const name = data.preferences.displayName;
  return (
    <>
      {vm.menu && (
        <button
          type="button"
          className="scrim"
          aria-label="Close navigation"
          onClick={() => vm.setMenu(false)}
        />
      )}
      <aside className={cn(vm.menu && "open")}>
        <div className="identity">
          <Brand />
          <Button
            className="mobile"
            variant="ghost"
            size="icon"
            aria-label="Close menu"
            onClick={() => vm.setMenu(false)}
          >
            <X />
          </Button>
        </div>
        <Button
          size="lg"
          className="new-chat"
          disabled={vm.busy}
          onClick={() => vm.go("")}
        >
          <Plus data-icon="inline-start" />
          New chat
        </Button>
        <nav className="nav-today" aria-label="Today">
          <Link
            to="/"
            data-active={vm.todayBoard || undefined}
            onClick={() => vm.setMenu(false)}
          >
            <Sun />
            Today
            <ChevronRight />
          </Link>
        </nav>
        <SidebarDomain
          label="Wellness"
          open={vm.wellnessOpen}
          onOpenChange={vm.setWellnessOpen}
        >
          {healthGroups.map((group) => {
            const ObjectIcon = healthObjectIcons[group.kind];
            const isActive = vm.regimen?.kind === group.kind;
            const target = isActive
              ? group.defaultPath
              : vm.healthPathFor(group.kind, vm.regimen?.view);
            return (
              <Link
                key={group.kind}
                to={target}
                data-active={isActive || undefined}
                onClick={() => vm.setMenu(false)}
              >
                <ObjectIcon />
                {group.label}
                <ChevronRight />
              </Link>
            );
          })}
          <Link
            to="/workouts"
            data-active={vm.workoutBoard || undefined}
            onClick={() => vm.setMenu(false)}
          >
            <Dumbbell />
            Workouts
            <ChevronRight />
          </Link>
        </SidebarDomain>
        <nav aria-label="Household">
          <p className="nav-label">Household</p>
          <Link
            to="/kitchen"
            data-active={vm.kitchenBoard || undefined}
            onClick={() => vm.setMenu(false)}
          >
            <CookingPot />
            Kitchen
            <ChevronRight />
          </Link>
          <Link
            to="/chores"
            data-active={vm.choresBoard || undefined}
            onClick={() => vm.setMenu(false)}
          >
            <ListChecks />
            Chores
            <ChevronRight />
          </Link>
          <Link
            to="/todos"
            data-active={vm.todosBoard || undefined}
            onClick={() => vm.setMenu(false)}
          >
            <CircleCheck />
            To-do list
            <ChevronRight />
          </Link>
        </nav>
        <nav aria-label="My settings">
          <p className="nav-label">My settings</p>
          {sections.map((section) => {
            const Icon = icons[section];
            return (
              <Link
                key={section}
                to={`/${section}`}
                data-active={vm.section === section || undefined}
                onClick={() => vm.setMenu(false)}
              >
                <Icon />
                {headings[section]}
                <ChevronRight />
              </Link>
            );
          })}
        </nav>
        {vm.chats.length > 0 && (
          <div className="recent">
            <p className="nav-label">Chats</p>
            {vm.chats.map((c) => (
              <ChatListItem
                key={c.id}
                chat={c}
                current={vm.chatBoard && c.id === vm.active}
                busy={vm.busy}
                onOpen={() => vm.go(c.id)}
                onRename={(title) => vm.renameChat(c.id, title)}
              />
            ))}
          </div>
        )}
        <div className="profile">
          <span className="avatar">{initials(name)}</span>
          <div>
            <strong className="truncate">{name}</strong>
            <small>Sean & Kelly</small>
          </div>
          <Button
            variant="ghost"
            size="icon-lg"
            aria-label="Sign out"
            title="Sign out"
            onClick={vm.logout}
          >
            <LogOut />
          </Button>
        </div>
      </aside>
    </>
  );
}

function HealthWorkspace({
  vm,
  sessionKey,
}: {
  vm: HouseholdVm;
  sessionKey: string;
}) {
  const active = vm.regimen!;
  const group = healthGroups.find((item) => item.kind === active.kind)!;
  return (
    <section className="peptide">
      <h1>{group.label}</h1>
      <Tabs
        value={active.view}
        onValueChange={(value) =>
          vm.openHealthView(active.kind, value as HealthView)
        }
      >
        <TabsList>
          {group.views.map(({ view, label }) => {
            const Icon = healthViewIcons[view];
            return (
              <TabsTrigger key={view} value={view}>
                <Icon />
                {label}
              </TabsTrigger>
            );
          })}
        </TabsList>
        <TabsContent value={active.view}>
          {active.view === "today" && (
            <TodayView
              key={active.kind}
              sessionKey={sessionKey}
              kind={active.kind}
            />
          )}
          {active.view === "calculator" && (
            <CalculatorView sessionKey={sessionKey} />
          )}
          {active.view === "history" && (
            <HistoryView
              key={active.kind}
              sessionKey={sessionKey}
              kind={active.kind}
            />
          )}
          {active.view === "cycles" && (
            <CyclesView
              key={active.kind}
              sessionKey={sessionKey}
              kind={active.kind}
            />
          )}
          {active.view === "streaks" && (
            <StreaksView
              key={active.kind}
              sessionKey={sessionKey}
              kind={active.kind}
            />
          )}
        </TabsContent>
      </Tabs>
    </section>
  );
}

function Welcome({ data }: { data: Settings }) {
  return (
    <div className="welcome">
      <img className="valley" src="/valley.svg" alt="" />
      <h1>Hello, {firstName(data.preferences.displayName)}.</h1>
      <p>
        Ask anything, log a protocol or workout, or add a recipe to Kitchen.
      </p>
    </div>
  );
}

function NotificationSettings({ sessionKey }: { sessionKey: string }) {
  const [status, setStatus] = useState("Checking notifications…");
  const [enabled, setEnabled] = useState(false);
  const [available, setAvailable] = useState(false);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!notificationsSupported()) {
        if (!cancelled) setStatus("This browser cannot receive notifications.");
        return;
      }
      await registerPushWorker();
      const endpoint = await currentPushEndpoint();
      const { publicKey, subscribed } = await repository(
        sessionKey,
      ).getPushPublicKey({ endpoint: endpoint ?? undefined });
      if (cancelled) return;
      setAvailable(Boolean(publicKey) || subscribed);
      setEnabled(subscribed);
      setStatus(
        !publicKey
          ? "Push check-ins are not configured on the server."
          : subscribed
            ? "Daily check-ins are on for this device."
            : "Get daily check-ins at 9:00 AM and 7:00 PM in your time zone.",
      );
    }
    void load().catch(() => {
      if (!cancelled)
        setStatus("Couldn’t check notifications. Reload to try again.");
    });
    return () => {
      cancelled = true;
    };
  }, [sessionKey]);

  async function sendTest() {
    setTesting(true);
    setStatus("Sending a test notification…");
    try {
      if (Notification.permission !== "granted") {
        setStatus(
          "Allow notifications for this site in your browser settings, then try again.",
        );
        return;
      }
      const endpoint = await currentPushEndpoint();
      const result = endpoint
        ? await repository(sessionKey).sendTestNotification({ endpoint })
        : null;
      const outcome = result?.status ?? "expired";
      if (outcome === "expired") setEnabled(false);
      setStatus(
        {
          accepted:
            "The push service accepted the test. If nothing appears, check system notifications for your browser and Focus settings.",
          expired:
            "This device’s subscription expired. Enable notifications again.",
          unavailable: "Push check-ins are not configured on the server.",
          failed:
            "Push delivery failed. Try turning notifications off and back on for this device.",
        }[outcome],
      );
    } catch {
      setStatus("Couldn’t send the test. Check your connection and try again.");
    } finally {
      setTesting(false);
    }
  }

  async function toggle() {
    setBusy(true);
    try {
      if (enabled) {
        await disablePushNotifications(sessionKey);
        setEnabled(false);
        setStatus("Daily check-ins are off for this device.");
      } else {
        await enablePushNotifications(sessionKey);
        setEnabled(true);
        setStatus("Daily check-ins are on for this device.");
      }
    } catch (error) {
      setStatus(
        error instanceof Error
          ? error.message
          : "Couldn’t update notifications.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="details flex flex-col items-start gap-3">
      <h2>Notifications</h2>
      <p role="status">{status}</p>
      {available && (
        <div className="flex flex-wrap gap-2">
          {enabled && (
            <Button disabled={busy || testing} onClick={sendTest}>
              {testing ? "Sending…" : "Send test notification"}
            </Button>
          )}
          <Button
            variant={enabled ? "outline" : "default"}
            disabled={busy || testing}
            onClick={() => void toggle()}
          >
            {enabled ? "Turn off notifications" : "Enable notifications"}
          </Button>
        </div>
      )}
      <small>
        On iPhone, add this app to the Home Screen before enabling
        notifications.
      </small>
    </div>
  );
}

function Details({ data, section }: { data: Settings; section: Section }) {
  const prefs = data.preferences;
  const rows = [
    ["Display name", prefs.displayName],
    ["Time zone", prefs.timeZone],
    ["Clock", prefs.clock],
  ];
  return (
    <div className="details">
      <h2>{headings[section]}</h2>
      <dl>
        {rows.map(([key, value]) => (
          <div key={key}>
            <dt>{key}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function Transcript({
  vm,
  sessionKey,
}: {
  vm: HouseholdVm;
  sessionKey: string;
}) {
  return (
    <div className="transcript" aria-live="polite">
      {vm.turns.map((turn) => (
        <article key={turn.id} className="turn">
          <UserTurn text={turn.question} images={turn.images} />
          <AssistantTurn
            text={
              turn.outcome ??
              (turn.preview && vm.latestPreview !== turn.preview.id
                ? vm.latestPreview
                  ? "Preview replaced"
                  : "Preview expired"
                : turn.text)
            }
            sources={turn.outcome ? undefined : turn.sources}
            activity={turn.activity}
            markdown={!turn.outcome}
          >
            {turn.settings &&
              sections.map((section) => (
                <Details
                  data={turn.settings!}
                  section={section}
                  key={section}
                />
              ))}
            {turn.recipes?.map((recipe) => (
              <RecipeCard
                key={recipe.id ?? recipe.title}
                recipe={recipe}
                sessionKey={sessionKey}
              />
            ))}
            {turn.preview &&
              (!turn.outcome || turn.outcome === "Change saved") && (
                <div className="review">
                  <div>
                    <h2>{turn.preview.title}</h2>
                    {turn.outcome === "Change saved" ? (
                      <Badge>
                        <Check />
                        Saved
                      </Badge>
                    ) : vm.latestPreview === turn.preview.id ? (
                      <Badge variant="secondary">
                        <Clock3 />
                        Preview
                      </Badge>
                    ) : (
                      <Badge variant="secondary">
                        <Clock3 />
                        Expired
                      </Badge>
                    )}
                  </div>
                  {turn.preview.recipe ? (
                    <RecipeCard
                      recipe={turn.preview.recipe}
                      sessionKey={sessionKey}
                    />
                  ) : (
                    turn.preview.changes.map((change) => (
                      <div key={change.label} className="diff">
                        <strong>{change.label}</strong>
                        {change.before ? (
                          <>
                            <span>
                              <small>From</small>
                              {change.before}
                            </span>
                            <span>
                              <small>To</small>
                              {change.after}
                            </span>
                          </>
                        ) : (
                          <span>{change.after}</span>
                        )}
                      </div>
                    ))
                  )}
                  {!turn.outcome && vm.latestPreview === turn.preview.id && (
                    <footer>
                      <Button
                        disabled={vm.busy}
                        onClick={() =>
                          vm.decide.mutate({
                            id: turn.preview!.id,
                            confirm: true,
                          })
                        }
                      >
                        <Check data-icon="inline-start" />
                        Confirm change
                      </Button>
                      <Button
                        variant="outline"
                        disabled={vm.busy}
                        onClick={() =>
                          vm.decide.mutate({
                            id: turn.preview!.id,
                            confirm: false,
                          })
                        }
                      >
                        Cancel
                      </Button>
                    </footer>
                  )}
                </div>
              )}
          </AssistantTurn>
        </article>
      ))}
      {vm.live && (
        <article className="turn">
          <UserTurn text={vm.live.question} images={vm.live.images} />
          <AssistantTurn
            text={vm.live.text}
            activity={vm.live}
            live
            markdown
            fallback={!vm.live.thinking && vm.live.tools.length === 0}
          />
        </article>
      )}
      <div ref={vm.bottom} />
    </div>
  );
}

function UserTurn({
  text,
  images,
}: {
  text: string;
  images?: ChatTranscriptTurn["images"];
}) {
  return (
    <Message align="end">
      <MessageContent>
        <Bubble align="end" variant="muted">
          <BubbleContent>
            {images?.length ? <ImageThumbs images={images} /> : null}
            {text ? <ChatMarkdown>{text}</ChatMarkdown> : null}
          </BubbleContent>
        </Bubble>
      </MessageContent>
    </Message>
  );
}

function AssistantTurn({
  text,
  sources,
  activity,
  live = false,
  fallback = false,
  markdown = true,
  children,
}: {
  text: string;
  sources?: Reply["sources"];
  activity?: TurnActivity;
  live?: boolean;
  fallback?: boolean;
  markdown?: boolean;
  children?: ReactNode;
}) {
  const presented = presentReply(text, sources);
  return (
    <Message>
      <MessageAvatar className="self-start">
        <img src="/sprig.svg" alt="" />
      </MessageAvatar>
      <MessageContent className="gap-3">
        {activity && (
          <ActivityPanel activity={activity} live={live} fallback={fallback} />
        )}
        {presented.markdown ? (
          markdown ? (
            <ChatMarkdown streaming={live}>{presented.markdown}</ChatMarkdown>
          ) : (
            <p>{presented.markdown}</p>
          )
        ) : null}
        {presented.sources.length > 0 && (
          <Sources sources={presented.sources} />
        )}
        {children}
      </MessageContent>
    </Message>
  );
}

function ActivityPanel({
  activity,
  live = false,
  fallback = false,
}: {
  activity: TurnActivity;
  live?: boolean;
  fallback?: boolean;
}) {
  const thinking =
    activity.thinking || (fallback ? "Working through that…" : "");
  return (
    <Trace>
      {(activity.thinking || fallback) && (
        <TraceCollapsible defaultOpen={live}>
          <TraceCollapsibleTrigger>
            <TraceLine status={live ? "running" : undefined}>
              <TraceIcon>
                {live ? (
                  <LoaderCircle className="animate-spin" />
                ) : (
                  <CircleCheck />
                )}
              </TraceIcon>
              <TraceTitle>
                {live && !activity.thinking ? "Thinking" : "Thought"}
              </TraceTitle>
            </TraceLine>
          </TraceCollapsibleTrigger>
          <TraceCollapsibleContent className="whitespace-pre-wrap">
            {thinking}
          </TraceCollapsibleContent>
        </TraceCollapsible>
      )}
      {activity.tools.map((tool) => (
        <ToolRow key={tool.id} tool={tool} />
      ))}
    </Trace>
  );
}

function ToolRow({ tool }: { tool: ToolStep }) {
  const Icon = tool.name === "web_search" ? Search : Wrench;
  const status =
    tool.status === "running"
      ? "running"
      : tool.status === "error"
        ? "error"
        : undefined;
  return (
    <TraceLine status={status}>
      <TraceIcon>
        {tool.status === "running" ? (
          <LoaderCircle className="animate-spin" />
        ) : tool.status === "error" ? (
          <CircleAlert />
        ) : (
          <Icon />
        )}
      </TraceIcon>
      <TraceTitle>{tool.title}</TraceTitle>
      {tool.detail ? <TraceDescription>{tool.detail}</TraceDescription> : null}
    </TraceLine>
  );
}

function Sources({ sources }: { sources: NonNullable<Reply["sources"]> }) {
  return (
    <Trace>
      <TraceCollapsible>
        <TraceCollapsibleTrigger>
          <TraceLine>
            <TraceIcon>
              <Globe />
            </TraceIcon>
            <TraceTitle>
              Used {sources.length}{" "}
              {sources.length === 1 ? "source" : "sources"}
            </TraceTitle>
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent>
          <Trace>
            {sources.map((source) => (
              <a
                key={source.url}
                href={source.url}
                target="_blank"
                rel="noreferrer"
              >
                <TraceLine>
                  <TraceTitle>
                    {sourceLabel(source)}
                    <span className="sr-only"> (opens in a new tab)</span>
                  </TraceTitle>
                  <TraceIcon>
                    <ArrowUpRight />
                  </TraceIcon>
                </TraceLine>
              </a>
            ))}
          </Trace>
        </TraceCollapsibleContent>
      </TraceCollapsible>
    </Trace>
  );
}

function Composer({ vm }: { vm: HouseholdVm }) {
  return <ChatComposer vm={vm} />;
}

export function Household({ sessionKey }: { sessionKey: string }) {
  const vm = useHousehold(sessionKey);
  const data = vm.settings.data;
  if (!data)
    return (
      <main className="gate">
        {vm.settings.isError ? (
          <>
            <p role="alert">Couldn’t load settings.</p>
            <Button onClick={() => vm.settings.refetch()}>Retry</Button>
          </>
        ) : (
          "Loading settings…"
        )}
      </main>
    );
  return (
    <div className="shell">
      <Sidebar vm={vm} data={data} />
      <main className="workspace">
        <header>
          <Button
            variant="ghost"
            size="icon"
            className="mobile"
            aria-label="Open menu"
            onClick={() => vm.setMenu(true)}
          >
            <Menu />
          </Button>
        </header>
        {vm.error && <p role="alert">{vm.error}</p>}
        {vm.todayBoard ? (
          <div className="scroll">
            <HouseholdToday sessionKey={sessionKey} />
          </div>
        ) : vm.regimen ? (
          <div className="scroll">
            <HealthWorkspace vm={vm} sessionKey={sessionKey} />
          </div>
        ) : vm.workoutBoard ? (
          <div className="scroll">
            <WorkoutWorkspace vm={vm} sessionKey={sessionKey} />
          </div>
        ) : vm.kitchenBoard ? (
          <div className="scroll">
            <KitchenWorkspace sessionKey={sessionKey} />
          </div>
        ) : vm.choresBoard || vm.todosBoard ? (
          <div className="scroll">
            <ChoresWorkspace sessionKey={sessionKey} />
          </div>
        ) : vm.section ? (
          <div className="scroll">
            <section className="manage">
              <Details data={data} section={vm.section} />
              <NotificationSettings sessionKey={sessionKey} />
              <Link to="/chat">Back to chat</Link>
            </section>
          </div>
        ) : (
          <>
            <div className="scroll">
              {vm.turns.length || vm.pending ? (
                <Transcript vm={vm} sessionKey={sessionKey} />
              ) : (
                <Welcome data={data} />
              )}
            </div>
            <Composer vm={vm} />
          </>
        )}
      </main>
    </div>
  );
}
