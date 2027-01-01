import {
  useRef,
  type ClipboardEvent,
  type DragEvent,
  type KeyboardEvent,
} from "react";
import { ArrowUp, ImagePlus, ShieldCheck } from "lucide-react";
import { CHAT_IMAGE_MAX, CHAT_MESSAGE_MAX } from "@house/contract";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "@house/ui/components/input-group";
import {
  chatImageAccept,
  clipboardImageFiles,
  filesToChatImages,
} from "./chat-images";
import { ImageThumbs } from "./image-thumbs";
import type { HouseholdVm } from "./view-model";

export function ChatComposer({ vm }: { vm: HouseholdVm }) {
  const fileInput = useRef<HTMLInputElement>(null);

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

  async function addFiles(files: Iterable<File>) {
    try {
      const next = await filesToChatImages(files, vm.images.length);
      if (next.length) vm.addImages(next);
    } catch (error) {
      vm.setError(
        error instanceof Error ? error.message : "Couldn’t attach that photo.",
      );
    }
  }

  function onPaste(event: ClipboardEvent<HTMLFormElement>) {
    const files = clipboardImageFiles(event.clipboardData);
    if (!files.length) return;
    event.preventDefault();
    void addFiles(files);
  }

  function onDrop(event: DragEvent<HTMLFormElement>) {
    event.preventDefault();
    void addFiles(event.dataTransfer.files);
  }

  return (
    <form
      className="composer"
      onSubmit={(event) => {
        event.preventDefault();
        vm.ask(vm.draft);
      }}
      onPaste={onPaste}
      onDrop={onDrop}
      onDragOver={(event) => event.preventDefault()}
    >
      <ImageThumbs images={vm.images} onRemove={vm.removeImage} />
      <InputGroup>
        <InputGroupTextarea
          rows={1}
          aria-label="Message"
          maxLength={CHAT_MESSAGE_MAX}
          ref={vm.input}
          placeholder="Ask anything, paste a photo, or tell me what object to update..."
          value={vm.draft}
          onChange={(event) =>
            vm.setDraft(event.target.value.slice(0, CHAT_MESSAGE_MAX))
          }
          onKeyDown={onKeyDown}
        />
        <InputGroupAddon align="block-end">
          <input
            ref={fileInput}
            type="file"
            accept={chatImageAccept}
            multiple
            hidden
            onChange={(event) => {
              if (event.target.files) void addFiles(event.target.files);
              event.target.value = "";
            }}
          />
          <InputGroupButton
            type="button"
            size="icon-sm"
            variant="ghost"
            aria-label="Attach photo"
            disabled={vm.busy || vm.images.length >= CHAT_IMAGE_MAX}
            onClick={() => fileInput.current?.click()}
          >
            <ImagePlus />
          </InputGroupButton>
          <span className="composer-count">
            {vm.draft.length}/{CHAT_MESSAGE_MAX.toLocaleString()}
          </span>
          <InputGroupButton
            type="submit"
            size="icon-sm"
            variant="default"
            aria-label="Send"
            disabled={vm.busy || (!vm.draft.trim() && vm.images.length === 0)}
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
