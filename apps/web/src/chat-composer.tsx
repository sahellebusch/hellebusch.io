import { useEffect, useState, type KeyboardEvent, type ReactNode } from "react";
import {
  ArrowUp,
  Bold,
  Code,
  Eye,
  Heading2,
  Italic,
  Lightbulb,
  List,
  Pencil,
  ShieldCheck,
  X,
} from "lucide-react";
import { CHAT_MESSAGE_MAX } from "@house/contract";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "@house/ui/components/input-group";
import { ChatMarkdown } from "./chat-markdown";
import type { HouseholdVm } from "./view-model";

function wrapSelection(
  value: string,
  start: number,
  end: number,
  before: string,
  after = before,
) {
  const selected = value.slice(start, end) || "text";
  const next =
    value.slice(0, start) + before + selected + after + value.slice(end);
  return {
    next,
    start: start + before.length,
    end: start + before.length + selected.length,
  };
}

function prefixLines(
  value: string,
  start: number,
  end: number,
  prefix: string,
) {
  const lineStart = value.lastIndexOf("\n", Math.max(0, start - 1)) + 1;
  const lineBreak = value.indexOf("\n", end);
  const lineEnd = lineBreak === -1 ? value.length : lineBreak;
  const block = value.slice(lineStart, lineEnd);
  const prefixed = block
    .split("\n")
    .map((line) => (line.startsWith(prefix) ? line : `${prefix}${line}`))
    .join("\n");
  return {
    next: value.slice(0, lineStart) + prefixed + value.slice(lineEnd),
    start: lineStart,
    end: lineStart + prefixed.length,
  };
}

export function ChatComposer({
  vm,
  ideas,
}: {
  vm: HouseholdVm;
  ideas?: ReactNode;
}) {
  const [preview, setPreview] = useState(false);

  useEffect(() => {
    if (!vm.draft) setPreview(false);
  }, [vm.draft]);

  function applyEdit(
    edit: (
      value: string,
      start: number,
      end: number,
    ) => { next: string; start: number; end: number },
  ) {
    const field = vm.input.current;
    if (!field || preview) return;
    const result = edit(vm.draft, field.selectionStart, field.selectionEnd);
    if (result.next.length > CHAT_MESSAGE_MAX) return;
    vm.setDraft(result.next);
    requestAnimationFrame(() => {
      field.focus();
      field.setSelectionRange(result.start, result.end);
    });
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "b") {
      event.preventDefault();
      applyEdit((value, start, end) => wrapSelection(value, start, end, "**"));
      return;
    }
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "i") {
      event.preventDefault();
      applyEdit((value, start, end) => wrapSelection(value, start, end, "*"));
      return;
    }
    if (
      event.key === "Enter" &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      vm.ask(vm.draft);
    }
  }

  return (
    <form
      className="composer"
      onSubmit={(event) => {
        event.preventDefault();
        vm.ask(vm.draft);
      }}
    >
      {ideas}
      <InputGroup>
        <div className="composer-toolbar" role="toolbar" aria-label="Markdown">
          <InputGroupButton
            size="icon-xs"
            aria-label="Bold"
            disabled={preview}
            onClick={() =>
              applyEdit((value, start, end) =>
                wrapSelection(value, start, end, "**"),
              )
            }
          >
            <Bold />
          </InputGroupButton>
          <InputGroupButton
            size="icon-xs"
            aria-label="Italic"
            disabled={preview}
            onClick={() =>
              applyEdit((value, start, end) =>
                wrapSelection(value, start, end, "*"),
              )
            }
          >
            <Italic />
          </InputGroupButton>
          <InputGroupButton
            size="icon-xs"
            aria-label="Heading"
            disabled={preview}
            onClick={() =>
              applyEdit((value, start, end) =>
                prefixLines(value, start, end, "## "),
              )
            }
          >
            <Heading2 />
          </InputGroupButton>
          <InputGroupButton
            size="icon-xs"
            aria-label="List"
            disabled={preview}
            onClick={() =>
              applyEdit((value, start, end) =>
                prefixLines(value, start, end, "- "),
              )
            }
          >
            <List />
          </InputGroupButton>
          <InputGroupButton
            size="icon-xs"
            aria-label="Code"
            disabled={preview}
            onClick={() =>
              applyEdit((value, start, end) =>
                wrapSelection(value, start, end, "`"),
              )
            }
          >
            <Code />
          </InputGroupButton>
          <InputGroupButton
            size="icon-xs"
            aria-label={preview ? "Edit markdown" : "Preview markdown"}
            aria-pressed={preview}
            onClick={() => setPreview((current) => !current)}
          >
            {preview ? <Pencil /> : <Eye />}
          </InputGroupButton>
          <span className="composer-count">
            {vm.draft.length}/{CHAT_MESSAGE_MAX.toLocaleString()}
          </span>
        </div>
        {preview ? (
          <section className="composer-preview" aria-label="Markdown preview">
            {vm.draft.trim() ? (
              <ChatMarkdown>{vm.draft}</ChatMarkdown>
            ) : (
              <p>Nothing to preview yet.</p>
            )}
          </section>
        ) : (
          <InputGroupTextarea
            rows={1}
            aria-label="Message"
            maxLength={CHAT_MESSAGE_MAX}
            ref={vm.input}
            placeholder="Ask anything, or change your settings…"
            value={vm.draft}
            onChange={(event) =>
              vm.setDraft(event.target.value.slice(0, CHAT_MESSAGE_MAX))
            }
            onKeyDown={onKeyDown}
          />
        )}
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
