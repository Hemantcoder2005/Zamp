import { pool, id, tx, event, wake, fail, str, uuid, ownedDoc } from "./core.mjs";
import { answerQuestion } from "./chat-answer.mjs";
import { loadChatRows, toChatCard } from "./chat-queries.mjs";

const ownerId = (user) => user.workspace_owner_id || user.id;

export async function ownedConversation(user, conversationId) {
  const { rows: [conversation] } = await pool.query(
    "SELECT * FROM conversations WHERE id=$1 AND user_id=$2", [uuid(conversationId), user.id]);
  if (!conversation) fail(404, "Conversation not found");
  return conversation;
}

function scopeFrom(body) {
  const scope = body.document_ids ?? [];
  if (!Array.isArray(scope) || scope.length > 20 || new Set(scope).size !== scope.length) fail(400, "Choose up to 20 distinct invoices");
  return scope.map(uuid);
}

export async function createConversation(user, body) {
  const scope = scopeFrom(body);
  for (const documentId of scope) await ownedDoc(pool, ownerId(user), documentId);
  const firstQuestion = body.initial_question?.trim();
  if (firstQuestion) {
    str(firstQuestion, "Question", 4000);
    // A repeated first question in the same scope opens its existing conversation.
    const { rows: [existing] } = await pool.query(`SELECT c.id,c.title,c.document_ids FROM conversations c
      JOIN LATERAL (SELECT content FROM chat_messages WHERE conversation_id=c.id AND role='user' ORDER BY ordinal LIMIT 1)m ON true
      WHERE c.user_id=$1 AND c.document_ids=$2::uuid[] AND lower(trim(m.content))=lower($3)
      ORDER BY c.updated_at DESC LIMIT 1`, [user.id, scope, firstQuestion]);
    if (existing) return { ...existing, reused: true };
  }
  const conversation = { id: id(), title: body.title ? str(body.title, "Title", 120) : "New conversation", document_ids: scope };
  await tx(async (client) => {
    await client.query("INSERT INTO conversations(id,user_id,title,document_ids) VALUES($1,$2,$3,$4)",
      [conversation.id, user.id, conversation.title, scope]);
    await event(client, user.id, "chat.created", null, null, { conversation_id: conversation.id });
  });
  void wake(user.id);
  return conversation;
}

function parseAnswer(content) {
  try {
    const value = JSON.parse(content);
    return value?.version === 2 ? value : null;
  } catch { return null; }
}

export async function sendMessage(user, conversationId, body) {
  const conversation = await ownedConversation(user, conversationId);
  const question = str(body.content, "Question", 4000);
  for (const documentId of conversation.document_ids) await ownedDoc(pool, ownerId(user), documentId);
  const { rows: history } = await pool.query(
    "SELECT role,content,citations,gaps,mode FROM chat_messages WHERE conversation_id=$1 AND user_id=$2 ORDER BY ordinal DESC LIMIT 8",
    [conversation.id, user.id]);
  const previous = history.find((message) => message.role === "assistant");
  const last = parseAnswer(previous?.content);
  const answer = await answerQuestion(user, question, conversation.document_ids, {
    lastResultIds: last?.resultIds || [], previousIntent: last?.intent, previousFilters: last?.filters,
  });
  const assistant = { id: id(), role: "assistant", content: JSON.stringify(answer), citations: answer.citations,
    gaps: answer.gaps, mode: "evidence", answer };
  await tx(async (client) => {
    await client.query("SELECT id FROM conversations WHERE id=$1 AND user_id=$2 FOR UPDATE", [conversation.id, user.id]);
    await client.query("INSERT INTO chat_messages(id,conversation_id,user_id,role,content) VALUES($1,$2,$3,'user',$4)",
      [id(), conversation.id, user.id, question]);
    await client.query("INSERT INTO chat_messages(id,conversation_id,user_id,role,content,citations,gaps,mode) VALUES($1,$2,$3,'assistant',$4,$5,$6,'evidence')",
      [assistant.id, conversation.id, user.id, assistant.content, JSON.stringify(assistant.citations), JSON.stringify(assistant.gaps)]);
    await client.query("UPDATE conversations SET title=CASE WHEN title='New conversation' THEN $3 ELSE title END,updated_at=now() WHERE id=$1 AND user_id=$2",
      [conversation.id, user.id, answer.title]);
    await event(client, user.id, "chat.updated", null, null, { conversation_id: conversation.id });
  });
  void wake(user.id);
  return assistant;
}

export async function listChatDocuments(user) {
  return (await loadChatRows(user)).map((row) => ({ id: row.id, name: row.name, seller: row.fields.vendor_name?.value || null, status: row.status }));
}

export async function listIgnoredChatDocuments(user) {
  if (user.role === "staff") return [];
  return (await pool.query("SELECT id,name,archived_at FROM documents WHERE user_id=$1 AND archived_at IS NOT NULL ORDER BY archived_at DESC LIMIT 100", [user.id])).rows;
}

export async function archiveFromChat(user, documentId, archived) {
  if (user.role === "staff") fail(403, "Only the workspace owner can ignore or restore a file");
  const document = await ownedDoc(pool, user.id, uuid(documentId));
  if (typeof archived !== "boolean") fail(400, "Choose whether to ignore or restore the file");
  await tx(async (client) => {
    await client.query("UPDATE documents SET archived_at=CASE WHEN $3 THEN now() ELSE NULL END,archived_by=CASE WHEN $3 THEN $2 ELSE NULL END WHERE id=$1 AND user_id=$2",
      [document.id, user.id, archived]);
    await event(client, user.id, archived ? "document.archived" : "document.restored", document.id);
  });
  void wake(user.id);
  return { id: document.id, archived };
}

const csvCell = (value) => `"${String(value ?? "").replaceAll('"', '""')}"`;
export async function exportChatResult(user, conversationId, messageId) {
  const conversation = await ownedConversation(user, conversationId);
  const { rows: [message] } = await pool.query(
    "SELECT content FROM chat_messages WHERE id=$1 AND conversation_id=$2 AND user_id=$3 AND role='assistant'",
    [uuid(messageId), conversation.id, user.id]);
  const answer = parseAnswer(message?.content);
  if (!answer?.exportable && answer?.intent !== "ExportList") fail(404, "Download is not available for this answer");
  const current = new Map((await loadChatRows(user, conversation.document_ids)).map((row) => [row.id, row]));
  const cards = answer.cards || [];
  if (cards.some((card) => !current.has(card.id) || JSON.stringify(toChatCard(current.get(card.id))) !== JSON.stringify(card)))
    fail(409, "Invoice details changed. Ask again to download the current list.");
  const columns = ["Seller", "Invoice number", "Date", "Total", "Status", "Reason", "File"];
  const lines = [columns.map(csvCell).join(","), ...cards.map((card) => [card.seller, card.number, card.date, card.total, card.status, card.reason, card.name].map(csvCell).join(","))];
  return new Response(`\uFEFF${lines.join("\r\n")}\r\n`, { headers: {
    "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": "attachment; filename=invoice-chat-results.csv",
    "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
  } });
}
