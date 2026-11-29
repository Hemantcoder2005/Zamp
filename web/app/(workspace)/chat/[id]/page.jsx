import { Suspense } from "react";
import { ChatScreen } from "../../../../components/chat/chat-screen";
export default function ConversationPage() {
  return (
    <Suspense>
      <ChatScreen />
    </Suspense>
  );
}
