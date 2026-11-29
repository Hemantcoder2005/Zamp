import { pool } from "./core.mjs";

export async function workspace(user) {
  const [documents, folders, runs, activity, counts, volume] =
    await Promise.all([
      pool.query(
        `SELECT d.*,r.status,r.active_stage,r.readiness,r.finished_at,
    (SELECT count(*)::int FROM pages p WHERE p.document_id=d.id) AS page_count,
    (SELECT p.id FROM pages p WHERE p.document_id=d.id ORDER BY p.position LIMIT 1) AS first_page_id,
    (SELECT p.preview_key FROM pages p WHERE p.document_id=d.id ORDER BY p.position LIMIT 1) AS first_preview_key,
    (SELECT f.mime FROM pages p JOIN files f ON f.id=p.file_id WHERE p.document_id=d.id ORDER BY p.position LIMIT 1) AS first_file_mime,
    (SELECT count(*)::int FROM page_findings p WHERE p.run_id=d.current_run_id AND length(trim(p.text))>0) AS readable_pages,
    (SELECT count(*)::int FROM page_findings p WHERE p.run_id=d.current_run_id AND p.skipped) AS skipped_pages,
    (SELECT count(*)::int FROM fields f WHERE f.run_id=d.current_run_id) AS field_count,
    cls.result AS classification,
    (SELECT COALESCE(c.value,f.machine_value) FROM fields f LEFT JOIN LATERAL (SELECT value FROM corrections WHERE field_id=f.id ORDER BY revision DESC LIMIT 1) c ON true WHERE f.run_id=d.current_run_id AND f.name='vendor_name') AS vendor,
    (SELECT COALESCE(c.value,f.machine_value) FROM fields f LEFT JOIN LATERAL (SELECT value FROM corrections WHERE field_id=f.id ORDER BY revision DESC LIMIT 1) c ON true WHERE f.run_id=d.current_run_id AND f.name='invoice_number') AS invoice_number
    FROM documents d LEFT JOIN runs r ON r.id=d.current_run_id
    LEFT JOIN stages cls ON cls.run_id=d.current_run_id AND cls.stage='classification' AND cls.scope='document'
    WHERE d.user_id=$1 ORDER BY d.created_at DESC`,
        [user.id],
      ),
      pool.query("SELECT * FROM folders WHERE user_id=$1 ORDER BY name", [
        user.id,
      ]),
      pool.query(
        "SELECT r.id,r.document_id,r.status,r.active_stage,r.readiness,r.created_at,r.finished_at,r.error,d.name AS document_name FROM runs r JOIN documents d ON d.id=r.document_id WHERE r.user_id=$1 ORDER BY CASE WHEN r.status IN ('queued','running') THEN 0 ELSE 1 END,r.created_at DESC LIMIT 100",
        [user.id],
      ),
      pool.query(
        "SELECT e.seq,e.type,e.document_id,e.run_id,e.payload,e.created_at,d.name AS document_name FROM events e LEFT JOIN documents d ON d.id=e.document_id WHERE e.user_id=$1 ORDER BY e.seq DESC LIMIT 12",
        [user.id],
      ),
      pool.query(
        `SELECT (SELECT count(*)::int FROM corrections WHERE user_id=$1) AS corrections,
    (SELECT count(*)::int FROM pages p JOIN documents d ON d.id=p.document_id WHERE d.user_id=$1) AS pages,
    (SELECT count(*)::int FROM runs WHERE user_id=$1) AS attempts`,
        [user.id],
      ),
      pool.query(
        `SELECT to_char(created_at AT TIME ZONE 'UTC','YYYY-MM-DD') AS day,count(*)::int AS count FROM documents WHERE user_id=$1 AND created_at>=date_trunc('day',now() AT TIME ZONE 'UTC')-interval '6 days' GROUP BY day ORDER BY day`,
        [user.id],
      ),
    ]);
  const docs = documents.rows;
  return {
    documents: docs,
    folders: folders.rows,
    runs: runs.rows,
    activity: activity.rows,
    uploads: volume.rows,
    stats: {
      documents: docs.length,
      folders: folders.rows.length,
      ...counts.rows[0],
      ready: docs.filter((d) => d.readiness?.status === "Ready").length,
      processing: docs.filter((d) => ["queued", "running"].includes(d.status))
        .length,
      attention: docs.filter(
        (d) =>
          !d.page_order_confirmed ||
          ["Blocked", "Partially ready"].includes(d.readiness?.status) ||
          d.status === "failed",
      ).length,
      readable_pages: docs.reduce((n, d) => n + d.readable_pages, 0),
      skipped_pages: docs.reduce((n, d) => n + d.skipped_pages, 0),
      jev_checked: docs.filter((d) => d.classification?.status === "complete")
        .length,
      jev_pending: docs.filter(
        (d) => d.current_run_id && d.classification?.status !== "complete",
      ).length,
    },
  };
}
