CREATE TABLE IF NOT EXISTS revocation_tasks(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),token text NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS maintenance_state(id text PRIMARY KEY,last_success_at timestamptz NOT NULL);
