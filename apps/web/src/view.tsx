import { Link } from "@tanstack/react-router";
import {
  ArrowUp,
  ArrowUpRight,
  Bell,
  CalendarDays,
  Calculator,
  Check,
  ChevronRight,
  Clock3,
  Flame,
  History,
  Lightbulb,
  LockKeyhole,
  LogOut,
  Menu,
  MessageCircle,
  Plus,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  X,
} from "lucide-react";
import { describe, reminderLabels, type Settings } from "@house/contract";
import { Badge } from "@house/ui/components/badge";
import { Button } from "@house/ui/components/button";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "@house/ui/components/input-group";
import { cn } from "@house/ui/lib/utils";
import {
  headings,
  sections,
  useHousehold,
  type HouseholdVm,
  type Section,
} from "./view-model";
import { CalculatorView } from "./domains/regimen/peptides/calculator";
import { CyclesView } from "./domains/regimen/view/cycles";
import { HistoryView } from "./domains/regimen/view/history";
import { TodayView } from "./domains/regimen/view/today";
import { StreaksView } from "./domains/platform/view/streaks";

const icons = {
  schedules: CalendarDays,
  reminders: Bell,
  preferences: SlidersHorizontal,
};

export function Brand() {
  return (
    <div className="brand">
      <img src="/sprig.svg" alt="" />
      Hellebusch
    </div>
  );
}

function Sidebar({ vm, data }: { vm: HouseholdVm; data: Settings }) {
  const name = data.preferences.displayName;
  return (
    <>
      {vm.menu && (
        <button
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
        <nav>
          <h2>Peptides</h2>
          {(
            [
              ["/peptides/today", "Today", Sun],
              ["/peptides/calculator", "Calculator", Calculator],
              ["/peptides/history", "History", History],
              ["/peptides/cycles", "Cycles", CalendarDays],
              ["/peptides/streaks", "Streaks", Flame],
            ] as const
          ).map(([to, label, Icon]) => (
            <Link key={to} to={to} onClick={() => vm.setMenu(false)}>
              <Icon />
              {label}
              <ChevronRight />
            </Link>
          ))}
        </nav>
        <nav>
          <h2>My settings</h2>
          {sections.map((section) => {
            const Icon = icons[section];
            return (
              <Link
                key={section}
                to={"/" + section}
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
                key={c.id}
                aria-current={!vm.section && c.id === vm.active}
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

function Welcome({ vm, data }: { vm: HouseholdVm; data: Settings }) {
  return (
    <div className="welcome">
      <img className="valley" src="/valley.svg" alt="" />
      <h1>Hello, {data.preferences.displayName}.</h1>
      <p>What would you like to change today?</p>
      <div className="examples">
        {sections.map((section) => {
          const Icon = icons[section];
          const prompt = vm.examples![section][0];
          return (
            <button
              key={section}
              className={cn("example", section)}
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
      {section === "schedules" ? (
        data.cycles.length ? (
          data.cycles.map((cycle) => (
            <div className="schedule" key={cycle.name}>
              <strong>{cycle.name}</strong>
              {describe(cycle, prefs.clock).map((line) => (
                <p key={line}>{line}</p>
              ))}
            </div>
          ))
        ) : (
          <p>You haven’t set up any schedules yet.</p>
        )
      ) : (
        <dl>
          {rows.map(([key, value]) => (
            <div key={key}>
              <dt>{key}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {section === "reminders" && (
        <small>Rules only · Push delivery isn’t connected.</small>
      )}
    </div>
  );
}

function Ideas({ vm, section }: { vm: HouseholdVm; section?: Section }) {
  return (
    <div className="ideas">
      <div>
        <Lightbulb />
        Choose a prompt to edit
      </div>
      {(section ? [section] : sections).map((key) => (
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
      {vm.turns.map(({ question, text, preview, settings, outcome }, index) => (
        <article key={index}>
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
          <p>Checking your settings…</p>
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
          placeholder="Ask about or change your settings…"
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
    <div
      className="shell"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          vm.setMenu(false);
          vm.setIdeas(false);
        }
      }}
    >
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
        {vm.peptide ? (
          <div className="scroll">
            {vm.peptide === "today" && <TodayView sessionKey={sessionKey} />}
            {vm.peptide === "calculator" && (
              <CalculatorView sessionKey={sessionKey} />
            )}
            {vm.peptide === "history" && (
              <HistoryView sessionKey={sessionKey} />
            )}
            {vm.peptide === "cycles" && <CyclesView sessionKey={sessionKey} />}
            {vm.peptide === "streaks" && (
              <StreaksView sessionKey={sessionKey} />
            )}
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
