import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowUp,
  ArrowUpRight,
  Bell,
  Calculator,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronRight,
  Clock3,
  Flame,
  FlaskConical,
  History,
  Lightbulb,
  LockKeyhole,
  LogOut,
  Menu,
  MessageCircle,
  Pill,
  Plus,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  X,
} from "lucide-react";
import {
  reminderLabels,
  type RegimenKind,
  type Settings,
} from "@house/contract";
import { Badge } from "@house/ui/components/badge";
import { Button } from "@house/ui/components/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@house/ui/components/collapsible";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "@house/ui/components/input-group";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@house/ui/components/tabs";
import { cn } from "@house/ui/lib/utils";
import { CalculatorView } from "./domains/health/peptides/calculator";
import { CyclesView } from "./domains/health/view/cycles";
import { HistoryView } from "./domains/health/view/history";
import { StreaksView } from "./domains/health/view/streaks";
import { TodayView } from "./domains/health/view/today";
import {
  headings,
  healthGroups,
  promptTopics,
  sections,
  useHousehold,
  type HealthView,
  type HouseholdVm,
  type PromptTopic,
  type Section,
} from "./view-model";

const icons: Record<PromptTopic, typeof CalendarDays> = {
  schedules: CalendarDays,
  reminders: Bell,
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
      <img src="/sprig.svg" alt="" />
      Hellebusch
    </div>
  );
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
        <SidebarDomain
          label="Health"
          open={vm.healthOpen}
          onOpenChange={vm.setHealthOpen}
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
        </SidebarDomain>
        <nav aria-label="My settings">
          <h2>My settings</h2>
          {sections.map((section) => {
            const Icon = icons[section];
            return (
              <Link
                key={section}
                to={`/${section}`}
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
            <h2>Chats in this tab</h2>
            {vm.chats.map((c) => (
              <button
                type="button"
                key={c.id}
                aria-current={!vm.section && !vm.regimen && c.id === vm.active}
                disabled={vm.busy}
                onClick={() => vm.go(c.id)}
              >
                <MessageCircle />
                <span className="truncate">{c.turns[0].question}</span>
              </button>
            ))}
          </div>
        )}
        <div className="profile">
          <span className="avatar">{name.charAt(0).toUpperCase()}</span>
          <div>
            <strong className="truncate">{name}</strong>
            <small>{data.preferences.timeZone.replaceAll("_", " ")}</small>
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

function Welcome({ vm, data }: { vm: HouseholdVm; data: Settings }) {
  return (
    <div className="welcome">
      <img className="valley" src="/valley.svg" alt="" />
      <h1>Hello, {data.preferences.displayName}.</h1>
      <p>Ask anything, or tell me what you’d like to change.</p>
      <div className="examples">
        {promptTopics.map((topic) => {
          const Icon = icons[topic];
          const prompt = vm.examples![topic][0];
          return (
            <button
              type="button"
              key={topic}
              className={cn("example", topic)}
              onClick={() => vm.ask(prompt)}
            >
              <span className="symbol">
                <Icon />
              </span>
              <span>{prompt}</span>
              <ArrowUpRight />
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Details({ data, section }: { data: Settings; section: Section }) {
  const prefs = data.preferences;
  const rows =
    section === "preferences"
      ? [
          ["Display name", prefs.displayName],
          ["Time zone", prefs.timeZone],
          ["Clock", prefs.clock],
        ]
      : Object.entries(reminderLabels).map(([key, label]) => [
          label,
          data.reminders[key as keyof typeof data.reminders] ? "On" : "Off",
        ]);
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
      {section === "reminders" && (
        <small>Rules only · Push delivery isn’t connected.</small>
      )}
    </div>
  );
}

function Ideas({ vm, section }: { vm: HouseholdVm; section?: Section }) {
  const topics: readonly PromptTopic[] = section ? [section] : promptTopics;
  return (
    <div className="ideas">
      <div>
        <Lightbulb />
        Choose a prompt to edit
      </div>
      {topics.map((key) => (
        <div key={key}>
          {!section && <h3>{headings[key]}</h3>}
          {vm.examples![key].map((value) => (
            <button
              type="button"
              key={value}
              onClick={() => vm.go(vm.active, value)}
            >
              {value}
              <ArrowUpRight />
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}

function Transcript({ vm }: { vm: HouseholdVm }) {
  return (
    <div className="transcript" aria-live="polite">
      {vm.turns.map(({ id, question, text, preview, settings, outcome }) => (
        <article key={id}>
          <p className="question">{question}</p>
          <div className="answer">
            <img src="/sprig.svg" alt="" />
            <div>
              <p>
                {outcome ??
                  (preview && vm.latestPreview !== preview.id
                    ? "Preview replaced"
                    : text)}
              </p>
              {settings &&
                sections.map((section) => (
                  <Details data={settings} section={section} key={section} />
                ))}
              {preview &&
                ((!outcome && vm.latestPreview === preview.id) ||
                  outcome === "Change saved") && (
                  <div className="review">
                    <div>
                      <h2>{preview.title}</h2>
                      {outcome === "Change saved" ? (
                        <Badge>
                          <Check />
                          Saved
                        </Badge>
                      ) : (
                        !outcome &&
                        vm.latestPreview === preview.id && (
                          <Badge variant="secondary">
                            <Clock3 />
                            Preview
                          </Badge>
                        )
                      )}
                    </div>
                    {preview.changes.map((change) => (
                      <div key={change.label} className="diff">
                        <strong>{change.label}</strong>
                        <span>
                          <small>From</small>
                          {change.before}
                        </span>
                        <span>
                          <small>To</small>
                          {change.after}
                        </span>
                      </div>
                    ))}
                    {preview.title === "Reminder settings" && (
                      <small>Rules only · Push delivery isn’t connected.</small>
                    )}
                    {!outcome && vm.latestPreview === preview.id && (
                      <footer>
                        <Button
                          disabled={vm.busy}
                          onClick={() =>
                            vm.decide.mutate({ id: preview.id, confirm: true })
                          }
                        >
                          <Check data-icon="inline-start" />
                          Confirm change
                        </Button>
                        <Button
                          variant="outline"
                          disabled={vm.busy}
                          onClick={() =>
                            vm.decide.mutate({ id: preview.id, confirm: false })
                          }
                        >
                          Cancel
                        </Button>
                      </footer>
                    )}
                  </div>
                )}
            </div>
          </div>
        </article>
      ))}
      {vm.pending && (
        <>
          <p className="question">{vm.pending}</p>
          <p>Thinking…</p>
        </>
      )}
      <div ref={vm.bottom} />
    </div>
  );
}

function Composer({ vm }: { vm: HouseholdVm }) {
  return (
    <form
      className="composer"
      onSubmit={(event) => {
        event.preventDefault();
        vm.ask(vm.draft);
      }}
    >
      {vm.ideas && <Ideas vm={vm} />}
      <InputGroup>
        <InputGroupTextarea
          rows={1}
          aria-label="Message"
          maxLength={500}
          ref={vm.input}
          placeholder="Ask anything, or change your settings…"
          value={vm.draft}
          onChange={(event) => vm.setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (
              event.key === "Enter" &&
              !event.shiftKey &&
              !event.nativeEvent.isComposing
            ) {
              event.preventDefault();
              vm.ask(vm.draft);
            }
          }}
        />
        <InputGroupAddon align="block-end">
          <InputGroupButton
            size="sm"
            aria-expanded={vm.ideas}
            onClick={() => vm.setIdeas(!vm.ideas)}
          >
            {vm.ideas ? (
              <X data-icon="inline-start" />
            ) : (
              <Lightbulb data-icon="inline-start" />
            )}
            Prompt ideas
          </InputGroupButton>
          <InputGroupButton
            type="submit"
            size="icon-sm"
            variant="default"
            aria-label="Send"
            disabled={vm.busy || !vm.draft.trim()}
          >
            <ArrowUp />
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
      <p>
        <ShieldCheck />
        You’ll review every change before it’s saved.
      </p>
    </form>
  );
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
          <Link to="/" onClick={() => vm.setMenu(false)}>
            <MessageCircle />
            Household chat
          </Link>
          <span>
            <LockKeyhole />
            Private to you
          </span>
        </header>
        {vm.error && <p role="alert">{vm.error}</p>}
        {vm.regimen ? (
          <div className="scroll">
            <HealthWorkspace vm={vm} sessionKey={sessionKey} />
          </div>
        ) : vm.section ? (
          <div className="scroll">
            <section className="manage">
              <Details data={data} section={vm.section} />
              <Ideas vm={vm} section={vm.section} />
              <Link to="/">Back to chat</Link>
            </section>
          </div>
        ) : (
          <>
            <div className="scroll">
              {vm.turns.length || vm.pending ? (
                <Transcript vm={vm} />
              ) : (
                <Welcome vm={vm} data={data} />
              )}
            </div>
            <Composer vm={vm} />
          </>
        )}
      </main>
    </div>
  );
}
