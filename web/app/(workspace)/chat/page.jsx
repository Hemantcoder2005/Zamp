import { Suspense } from "react";
import { ChatScreen } from "../../../components/chat/chat-screen";
export default function ChatPage() {
  return (
    <Suspense>
      <ChatScreen />
    </Suspense>
  );
}
