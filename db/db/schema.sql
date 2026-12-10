-- Users of the app. Passwords are stored only as bcrypt hashes.
CREATE TABLE users (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Rows from orders.csv. Every row belongs to one user.
CREATE TABLE orders (
  id             BIGSERIAL PRIMARY KEY,
  user_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  row_number     INT NOT NULL,          -- line in the uploaded file, for tracing
  order_id       TEXT NOT NULL,         -- normalised (trimmed, uppercase)
  order_id_raw   TEXT NOT NULL,         -- exactly as it appeared in the file
  order_date     TIMESTAMPTZ,
  customer_email TEXT,
  currency       TEXT NOT NULL,
  gross_amount   NUMERIC(12,2) NOT NULL,
  discount       NUMERIC(12,2),
  net_amount     NUMERIC(12,2) NOT NULL,
  status         TEXT NOT NULL
);

-- Rows from payments.csv.
CREATE TABLE payments (
  id                  BIGSERIAL PRIMARY KEY,
  user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  row_number          INT NOT NULL,
  transaction_ref     TEXT NOT NULL,
  processed_at        TIMESTAMPTZ,
  order_reference     TEXT NOT NULL,    -- normalised
  order_reference_raw TEXT NOT NULL,
  currency            TEXT NOT NULL,
  amount              NUMERIC(12,2) NOT NULL,
  fee                 NUMERIC(12,2) NOT NULL,
  net_settled         NUMERIC(12,2) NOT NULL,
  type                TEXT NOT NULL,    -- charge | refund
  status              TEXT NOT NULL     -- settled | pending | failed
);

-- Output of the reconciliation engine. Rebuilt on every run.
CREATE TABLE discrepancies (
  id              BIGSERIAL PRIMARY KEY,
  user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type            TEXT NOT NULL,
  severity        TEXT NOT NULL,        -- high | medium | low | info
  order_id        TEXT,
  transaction_ref TEXT,
  currency        TEXT,
  expected_amount NUMERIC(12,2),
  actual_amount   NUMERIC(12,2),
  amount_at_risk  NUMERIC(12,2) NOT NULL DEFAULT 0,
  details         TEXT NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX orders_user_idx        ON orders(user_id);
CREATE INDEX payments_user_idx      ON payments(user_id);
CREATE INDEX discrepancies_user_idx ON discrepancies(user_id);
CREATE TABLE reconciliation_runs (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  summary JSONB NOT NULL,
  ran_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);