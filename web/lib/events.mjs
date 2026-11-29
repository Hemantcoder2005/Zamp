import { pool, redis } from "./core.mjs";
export function eventStream(req, user) {
  const url = new URL(req.url),
    raw =
      req.headers.get("last-event-id") || url.searchParams.get("after") || "0";
  if (!/^\d{1,19}$/.test(raw) || BigInt(raw) > 9223372036854775807n)
    return Response.json({ error: "Invalid event cursor" }, { status: 400 });
  let cursor = BigInt(raw),
    closed = false,
    timer,
    subscriber,
    busy = false,
    controller;
  const encoder = new TextEncoder();
  const close = () => {
    if (closed) return;
    closed = true;
    clearInterval(timer);
    subscriber?.disconnect();
    try {
      controller.close();
    } catch {}
  };
  const push = (text) => {
    if (!closed) controller.enqueue(encoder.encode(text));
  };
  const poll = async () => {
    if (busy || closed) return;
    busy = true;
    try {
      const valid = await pool.query(
        "SELECT 1 FROM sessions WHERE token_hash=$1 AND expires_at>now()",
        [user.tokenHash],
      );
      if (!valid.rowCount) {
        close();
        return;
      }
      while (!closed) {
        const { rows } = await pool.query(
          "SELECT seq,type,document_id,run_id,payload,created_at FROM events WHERE user_id=$1 AND seq>$2 ORDER BY seq LIMIT 100",
          [user.id, cursor.toString()],
        );
        for (const e of rows) {
          push(`id: ${e.seq}\nevent: update\ndata: ${JSON.stringify(e)}\n\n`);
          cursor = BigInt(e.seq);
        }
        if (rows.length < 100) break;
      }
      push(": heartbeat\n\n");
      if (url.searchParams.get("once") === "true") close();
    } catch {
      push(": database retry\n\n");
    } finally {
      busy = false;
    }
  };
  const stream = new ReadableStream({
    start(c) {
      controller = c;
      push("retry: 2000\n\n");
      subscriber = redis.duplicate();
      subscriber.on("error", () => {});
      subscriber.on("message", () => void poll());
      subscriber.subscribe(`events:${user.id}`).catch(() => {});
      timer = setInterval(poll, 2000);
      void poll();
      req.signal.addEventListener("abort", close, { once: true });
      if (req.signal.aborted) close();
    },
    cancel: close,
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
