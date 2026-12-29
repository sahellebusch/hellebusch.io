import type { KeyboardEvent, ReactNode } from "react";
import { ArrowUp, Lightbulb, ShieldCheck, X } from "lucide-react";
import { CHAT_MESSAGE_MAX } from "@house/contract";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "@house/ui/components/input-group";
import type { HouseholdVm } from "./view-model";

export function ChatComposer({
  vm,
  ideas,
}: {
  vm: HouseholdVm;
  ideas?: ReactNode;
}) {
  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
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
          <span className="composer-count">
            {vm.draft.length}/{CHAT_MESSAGE_MAX.toLocaleString()}
          </span>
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
