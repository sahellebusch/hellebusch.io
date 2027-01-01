import { Controller, Inject } from "@nestjs/common";
import { Implement, implement } from "@orpc/nest";
import { contract } from "@house/contract";
import { MemberSession } from "../../../identity/application/services/household-access.guard";
import type { Session } from "../../../identity/domain/entities/session.entity";
import { ChatConversationService } from "../services/chat-conversation.service";
import { HouseholdChatService } from "../services/household-chat.service";

@Controller()
export class ChatOrpcController {
  constructor(
    @Inject(HouseholdChatService)
    private readonly chat: HouseholdChatService,
    @Inject(ChatConversationService)
    private readonly conversations: ChatConversationService,
  ) {}

  @Implement(contract.send)
  send(@MemberSession() session: Session) {
    return implement(contract.send).handler(({ input }) =>
      this.chat.send(
        session,
        input.message,
        input.conversationId,
        input.images,
      ),
    );
  }

  @Implement(contract.stream)
  stream(@MemberSession() session: Session) {
    return implement(contract.stream).handler(({ input }) =>
      this.chat.stream(
        session,
        input.message,
        input.conversationId,
        input.images,
      ),
    );
  }

  @Implement(contract.decide)
  decide(@MemberSession() session: Session) {
    return implement(contract.decide).handler(({ input }) =>
      this.chat.decide(session, input.id, input.confirm),
    );
  }

  @Implement(contract.listConversations)
  listConversations(@MemberSession() session: Session) {
    return implement(contract.listConversations).handler(({ input }) =>
      this.conversations.list(session, input),
    );
  }

  @Implement(contract.getConversation)
  getConversation(@MemberSession() session: Session) {
    return implement(contract.getConversation).handler(({ input }) =>
      this.conversations.get(session, input.id),
    );
  }

  @Implement(contract.renameConversation)
  renameConversation(@MemberSession() session: Session) {
    return implement(contract.renameConversation).handler(({ input }) =>
      this.conversations.rename(session, input.id, input.title),
    );
  }
}
