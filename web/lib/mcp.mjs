import { tools, callDocumentTool } from "./document-tools.mjs";
import { jsonBody, csrf } from "./core.mjs";
export async function mcp(req, user) {
  csrf(req);
  const headers = {
    "Cache-Control": "no-store",
    "MCP-Protocol-Version": "2025-03-26",
  };
  if (req.method === "GET")
    return new Response(null, {
      status: 405,
      headers: { ...headers, Allow: "POST" },
    });
  let input;
  try {
    input = await jsonBody(req);
  } catch {
    return Response.json(
      {
        jsonrpc: "2.0",
        id: null,
        error: { code: -32700, message: "Invalid JSON" },
      },
      { status: 400, headers },
    );
  }
  async function handle(message) {
    const reply = (result, error) => ({
      jsonrpc: "2.0",
      id:
        typeof message?.id === "string" || typeof message?.id === "number"
          ? message.id
          : null,
      ...(error ? { error } : { result }),
    });
    if (
      !message ||
      Array.isArray(message) ||
      message.jsonrpc !== "2.0" ||
      typeof message.method !== "string"
    )
      return reply(null, {
        code: -32600,
        message: "Invalid JSON-RPC 2.0 request",
      });
    if (message.id === undefined) {
      if (message.method.startsWith("notifications/")) return null;
      return reply(null, { code: -32600, message: "Request ID required" });
    }
    if (message.method === "initialize")
      return reply({
        protocolVersion: "2025-03-26",
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "invoice-workspace", version: "1.0.0" },
        instructions:
          "Private, read-only invoice evidence tools. Ownership comes from the current session. No payment approval or write tools are exposed.",
      });
    if (message.method === "ping") return reply({});
    if (message.method === "tools/list") return reply({ tools });
    if (message.method === "tools/call") {
      try {
        const result = await callDocumentTool(
          user,
          message.params?.name,
          message.params?.arguments ?? {},
        );
        return reply({
          content: [{ type: "text", text: JSON.stringify(result) }],
          isError: false,
        });
      } catch (e) {
        if (!e.status) console.error("Document tool failure", e.code || e.name);
        return reply({
          content: [
            {
              type: "text",
              text: e.status
                ? e.message
                : "Document evidence is temporarily unavailable",
            },
          ],
          isError: true,
        });
      }
    }
    return reply(null, { code: -32601, message: "Method not found" });
  }
  if (Array.isArray(input)) {
    if (!input.length || input.length > 10)
      return Response.json(
        {
          jsonrpc: "2.0",
          id: null,
          error: {
            code: -32600,
            message: "Batch must contain 1 to 10 messages",
          },
        },
        { status: 400, headers },
      );
    const replies = [];
    for (const message of input) {
      const response = await handle(message);
      if (response) replies.push(response);
    }
    return replies.length
      ? Response.json(replies, { headers })
      : new Response(null, { status: 202, headers });
  }
  const response = await handle(input);
  return response
    ? Response.json(response, { headers })
    : new Response(null, { status: 202, headers });
}
