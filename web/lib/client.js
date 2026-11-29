export async function api(path, options = {}) {
  const response = await fetch(`/api/${path}`, {
    ...options,
    headers:
      options.body instanceof FormData
        ? options.headers
        : { "Content-Type": "application/json", ...options.headers },
  });
  const data = await response.json();
  if (!response.ok) {
    const error = new Error(
      data.error || "Something went wrong. Please try again.",
    );
    error.status = response.status;
    throw error;
  }
  return data;
}
export const command = (path, method, body) =>
  api(path, {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
export const formatDate = (value) =>
  value
    ? new Date(value).toLocaleDateString(undefined, {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "—";
export function relativeTime(value) {
  const minutes = Math.max(
    0,
    Math.floor((Date.now() - new Date(value)) / 60000),
  );
  return minutes < 1
    ? "Just now"
    : minutes < 60
      ? `${minutes}m ago`
      : minutes < 1440
        ? `${Math.floor(minutes / 60)}h ago`
        : formatDate(value);
}
export function documentStatus(doc) {
  return doc.status === "queued"
    ? "Queued"
    : doc.status === "running"
      ? "Processing"
      : doc.status === "failed"
        ? "Failed"
        : doc.readiness?.status ||
          (!doc.page_order_confirmed ? "Check page order" : "Not processed");
}
