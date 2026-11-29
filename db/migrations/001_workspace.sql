CREATE TABLE users (
 id uuid PRIMARY KEY, email text UNIQUE NOT NULL, password_hash text NOT NULL,
 name text NOT NULL, company text NOT NULL DEFAULT '', event_seq bigint NOT NULL DEFAULT 0,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE sessions (token_hash text PRIMARY KEY, user_id uuid NOT NULL REFERENCES users(id), expires_at timestamptz NOT NULL);
CREATE TABLE login_attempts (key text PRIMARY KEY, attempts int NOT NULL DEFAULT 0, window_start timestamptz NOT NULL DEFAULT now());
CREATE TABLE folders (
 id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES users(id), parent_id uuid REFERENCES folders(id), name text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(id,user_id)
);
ALTER TABLE folders ADD CONSTRAINT folder_owner FOREIGN KEY(parent_id,user_id) REFERENCES folders(id,user_id);
CREATE TABLE documents (
 id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES users(id), folder_id uuid,
 name text NOT NULL, revision int NOT NULL DEFAULT 1, page_order_confirmed boolean NOT NULL DEFAULT false,
 current_run_id uuid, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(id,user_id),
 FOREIGN KEY(folder_id,user_id) REFERENCES folders(id,user_id)
);
CREATE TABLE files (
 id uuid PRIMARY KEY, document_id uuid NOT NULL REFERENCES documents(id), object_key text UNIQUE NOT NULL,
 name text NOT NULL, mime text NOT NULL, bytes bigint NOT NULL, sha256 text NOT NULL
);
CREATE TABLE pages (
 id uuid PRIMARY KEY, document_id uuid NOT NULL REFERENCES documents(id), file_id uuid NOT NULL REFERENCES files(id),
 original_page int NOT NULL, position int NOT NULL, preview_key text, width real, height real,
 UNIQUE(document_id,position) DEFERRABLE INITIALLY DEFERRED, UNIQUE(file_id,original_page)
);
CREATE TABLE runs (
 id uuid PRIMARY KEY, document_id uuid NOT NULL REFERENCES documents(id), user_id uuid NOT NULL REFERENCES users(id),
 status text NOT NULL CHECK(status IN ('queued','running','completed','failed')), active_stage text NOT NULL DEFAULT 'queued',
 config jsonb NOT NULL, config_version text NOT NULL, models jsonb NOT NULL, readiness jsonb,
 created_at timestamptz NOT NULL DEFAULT now(), started_at timestamptz, finished_at timestamptz, error text,
 FOREIGN KEY(document_id,user_id) REFERENCES documents(id,user_id)
);
CREATE UNIQUE INDEX one_active_document_run ON runs(document_id) WHERE status IN ('queued','running');
ALTER TABLE documents ADD FOREIGN KEY(current_run_id) REFERENCES runs(id);
CREATE TABLE dispatch_outbox (
 run_id uuid PRIMARY KEY REFERENCES runs(id), delivered_at timestamptz, last_sent_at timestamptz
);
CREATE TABLE stages (
 run_id uuid NOT NULL REFERENCES runs(id), stage text NOT NULL, scope text NOT NULL,
 result jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(run_id,stage,scope)
);
CREATE TABLE page_findings (
 run_id uuid NOT NULL REFERENCES runs(id), page_id uuid NOT NULL REFERENCES pages(id),
 classification text NOT NULL, text text NOT NULL, regions jsonb NOT NULL, warnings jsonb NOT NULL,
 skipped boolean NOT NULL DEFAULT false, PRIMARY KEY(run_id,page_id)
);
CREATE TABLE fields (
 id uuid PRIMARY KEY, run_id uuid NOT NULL REFERENCES runs(id), page_id uuid NOT NULL REFERENCES pages(id),
 name text NOT NULL, machine_value text NOT NULL, confidence real NOT NULL,
 region jsonb NOT NULL, crop_key text, UNIQUE(run_id,name)
);
CREATE TABLE corrections (
 id uuid PRIMARY KEY, document_id uuid NOT NULL REFERENCES documents(id), field_id uuid NOT NULL REFERENCES fields(id),
 user_id uuid NOT NULL REFERENCES users(id), revision int NOT NULL, value text NOT NULL, reason text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(document_id,revision)
);
CREATE TABLE events (
 user_id uuid NOT NULL REFERENCES users(id), seq bigint NOT NULL, type text NOT NULL,
 document_id uuid REFERENCES documents(id), run_id uuid REFERENCES runs(id), payload jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(user_id,seq)
);
CREATE INDEX documents_owner ON documents(user_id,folder_id);
CREATE INDEX runs_owner ON runs(user_id,created_at DESC);
CREATE INDEX events_document ON events(document_id,seq);
