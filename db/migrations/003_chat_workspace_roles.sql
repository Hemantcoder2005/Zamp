-- Staff accounts read invoices from one explicitly assigned shopkeeper workspace.
-- Existing accounts remain owners. Assignment is managed outside document chat.
ALTER TABLE users ADD COLUMN role text NOT NULL DEFAULT 'owner'
  CHECK (role IN ('owner', 'staff'));
ALTER TABLE users ADD COLUMN workspace_owner_id uuid REFERENCES users(id);
ALTER TABLE users ADD CONSTRAINT staff_workspace_assignment CHECK (
  (role = 'owner' AND workspace_owner_id IS NULL) OR
  (role = 'staff' AND workspace_owner_id IS NOT NULL AND workspace_owner_id <> id)
);
CREATE INDEX users_workspace_staff ON users(workspace_owner_id) WHERE role = 'staff';

-- A reversible ignore action keeps the document and its source history intact.
ALTER TABLE documents ADD COLUMN archived_at timestamptz;
ALTER TABLE documents ADD COLUMN archived_by uuid REFERENCES users(id);
ALTER TABLE documents ADD CONSTRAINT archive_actor_pair CHECK (
  (archived_at IS NULL AND archived_by IS NULL) OR
  (archived_at IS NOT NULL AND archived_by IS NOT NULL)
);
