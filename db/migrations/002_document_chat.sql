CREATE TABLE conversations (
 id uuid PRIMARY KEY,
 user_id uuid NOT NULL REFERENCES users(id),
 title text NOT NULL,
 document_ids uuid[] NOT NULL DEFAULT '{}',
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(id,user_id)
);
CREATE TABLE chat_messages (
 id uuid PRIMARY KEY,
 conversation_id uuid NOT NULL REFERENCES conversations(id),
 user_id uuid NOT NULL REFERENCES users(id),
 role text NOT NULL CHECK(role IN ('user','assistant')),
 content text NOT NULL,
 citations jsonb NOT NULL DEFAULT '[]',
 gaps jsonb NOT NULL DEFAULT '[]',
 mode text NOT NULL DEFAULT 'evidence',
 created_at timestamptz NOT NULL DEFAULT now(),
 ordinal bigint GENERATED ALWAYS AS IDENTITY,
 FOREIGN KEY(conversation_id,user_id) REFERENCES conversations(id,user_id)
);
CREATE INDEX conversation_owner ON conversations(user_id,updated_at DESC);
CREATE INDEX chat_message_order ON chat_messages(conversation_id,ordinal);
