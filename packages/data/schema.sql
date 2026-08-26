CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE roles (
    id          SMALLSERIAL PRIMARY KEY,
    code        TEXT NOT NULL UNIQUE,
    name        TEXT NOT NULL
);

CREATE TABLE permissions (
    id          SMALLSERIAL PRIMARY KEY,
    code        TEXT NOT NULL UNIQUE,
    name        TEXT NOT NULL
);

CREATE TABLE role_permissions (
    role_id         SMALLINT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    permission_id   SMALLINT NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
    PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE staff_users (
    id              SERIAL PRIMARY KEY,
    email           TEXT NOT NULL UNIQUE,
    name            TEXT NOT NULL,
    password_hash   TEXT NOT NULL,
    role_id         SMALLINT NOT NULL REFERENCES roles(id),
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE customers (
    id              SERIAL PRIMARY KEY,
    gender          TEXT NOT NULL,
    age             SMALLINT NOT NULL,
    city            TEXT NOT NULL,
    register_date   DATE NOT NULL,
    last_login_at   TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE products (
    id              TEXT PRIMARY KEY,
    name            TEXT NOT NULL,
    category        TEXT NOT NULL,
    brand           TEXT NOT NULL,
    price           NUMERIC(12, 2) NOT NULL,
    cost            NUMERIC(12, 2) NOT NULL,
    status          TEXT NOT NULL DEFAULT 'on_sale',
    specs           TEXT NOT NULL DEFAULT '',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE inventory (
    product_id      TEXT PRIMARY KEY REFERENCES products(id),
    stock           INTEGER NOT NULL,
    reserved_stock  INTEGER NOT NULL DEFAULT 0,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE orders (
    id                  TEXT PRIMARY KEY,
    customer_id         INTEGER NOT NULL REFERENCES customers(id),
    status              TEXT NOT NULL,
    payment_amount      NUMERIC(12, 2) NOT NULL DEFAULT 0,
    discount_amount     NUMERIC(12, 2) NOT NULL DEFAULT 0,
    refund_amount       NUMERIC(12, 2) NOT NULL DEFAULT 0,
    tracking_no         TEXT NOT NULL DEFAULT '',
    remark              TEXT NOT NULL DEFAULT '',
    created_at          TIMESTAMPTZ NOT NULL
);

CREATE INDEX idx_orders_created_at ON orders (created_at);
CREATE INDEX idx_orders_status ON orders (status);
CREATE INDEX idx_orders_customer ON orders (customer_id);

CREATE TABLE order_items (
    id                  BIGSERIAL PRIMARY KEY,
    order_id            TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    product_id          TEXT NOT NULL REFERENCES products(id),
    quantity            INTEGER NOT NULL,
    unit_price          NUMERIC(12, 2) NOT NULL,
    discount_amount     NUMERIC(12, 2) NOT NULL DEFAULT 0,
    payment_amount      NUMERIC(12, 2) NOT NULL,
    refund_amount       NUMERIC(12, 2) NOT NULL DEFAULT 0
);

CREATE INDEX idx_order_items_product ON order_items (product_id);
CREATE INDEX idx_order_items_order ON order_items (order_id);

CREATE TABLE reviews (
    id              SERIAL PRIMARY KEY,
    customer_id     INTEGER NOT NULL REFERENCES customers(id),
    product_id      TEXT NOT NULL REFERENCES products(id),
    rating          SMALLINT NOT NULL,
    content         TEXT NOT NULL,
    reply           TEXT NOT NULL DEFAULT '',
    replied_at      TIMESTAMPTZ,
    replied_by      INTEGER REFERENCES staff_users(id),
    created_at      TIMESTAMPTZ NOT NULL
);

CREATE INDEX idx_reviews_product ON reviews (product_id);
CREATE INDEX idx_reviews_created ON reviews (created_at);

CREATE TABLE campaigns (
    id              TEXT PRIMARY KEY,
    name            TEXT NOT NULL,
    product_id      TEXT NOT NULL REFERENCES products(id),
    daily_budget    NUMERIC(12, 2) NOT NULL,
    status          TEXT NOT NULL DEFAULT 'active',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE campaign_daily_stats (
    campaign_id     TEXT NOT NULL REFERENCES campaigns(id),
    stat_date       DATE NOT NULL,
    impressions     INTEGER NOT NULL,
    clicks          INTEGER NOT NULL,
    cost            NUMERIC(12, 2) NOT NULL,
    orders_count    INTEGER NOT NULL,
    gmv             NUMERIC(12, 2) NOT NULL,
    PRIMARY KEY (campaign_id, stat_date)
);

CREATE INDEX idx_campaign_stats_date ON campaign_daily_stats (stat_date);

CREATE TABLE competitors (
    id      SERIAL PRIMARY KEY,
    name    TEXT NOT NULL UNIQUE
);

CREATE TABLE competitor_offers (
    id              SERIAL PRIMARY KEY,
    competitor_id   INTEGER NOT NULL REFERENCES competitors(id),
    product_id      TEXT NOT NULL REFERENCES products(id),
    offer_name      TEXT NOT NULL,
    price           NUMERIC(12, 2) NOT NULL,
    rating          NUMERIC(3, 2) NOT NULL,
    selling_point   TEXT NOT NULL,
    updated_at      DATE NOT NULL
);

CREATE TABLE tasks (
    id                  SERIAL PRIMARY KEY,
    title               TEXT NOT NULL,
    description         TEXT,
    assignee_id         INTEGER REFERENCES staff_users(id),
    priority            TEXT NOT NULL DEFAULT 'medium',
    status              TEXT NOT NULL DEFAULT 'todo',
    source              TEXT NOT NULL DEFAULT 'manual',
    due_date            DATE,
    created_by          INTEGER REFERENCES staff_users(id),
    related_product_id  TEXT REFERENCES products(id),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE approvals (
    id              SERIAL PRIMARY KEY,
    action_type     TEXT NOT NULL,
    payload_json    JSONB NOT NULL,
    requester_id    INTEGER NOT NULL REFERENCES staff_users(id),
    reviewer_id     INTEGER REFERENCES staff_users(id),
    status          TEXT NOT NULL DEFAULT 'pending',
    agent_run_id    TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    reviewed_at     TIMESTAMPTZ,
    decision_note   TEXT
);

CREATE TABLE knowledge_documents (
    id          SERIAL PRIMARY KEY,
    title       TEXT NOT NULL,
    category    TEXT NOT NULL,
    content     TEXT NOT NULL,
    version     INTEGER NOT NULL DEFAULT 1,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE knowledge_chunks (
    id              SERIAL PRIMARY KEY,
    document_id     INTEGER NOT NULL REFERENCES knowledge_documents(id) ON DELETE CASCADE,
    chunk_index     INTEGER NOT NULL,
    content         TEXT NOT NULL,
    embedding       vector(1536)
);

CREATE TABLE agent_runs (
    id              TEXT PRIMARY KEY,
    user_id         INTEGER NOT NULL REFERENCES staff_users(id),
    query           TEXT NOT NULL,
    status          TEXT NOT NULL,
    answer          TEXT,
    token_in        INTEGER DEFAULT 0,
    token_out       INTEGER DEFAULT 0,
    latency_ms      INTEGER DEFAULT 0,
    langsmith_url   TEXT,
    trace_backend   TEXT NOT NULL DEFAULT 'local',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE agent_spans (
    id              SERIAL PRIMARY KEY,
    run_id          TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
    name            TEXT NOT NULL,
    span_type       TEXT NOT NULL,
    input_json      JSONB,
    output_json     JSONB,
    duration_ms     INTEGER DEFAULT 0,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_spans_run ON agent_spans (run_id);

CREATE TABLE audit_logs (
    id          SERIAL PRIMARY KEY,
    user_id     INTEGER REFERENCES staff_users(id),
    action      TEXT NOT NULL,
    resource    TEXT NOT NULL,
    detail_json JSONB,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS business_calendar (
    business_date DATE PRIMARY KEY
);

CREATE TABLE IF NOT EXISTS crm_leads (
    id              SERIAL PRIMARY KEY,
    name            TEXT NOT NULL,
    company         TEXT NOT NULL DEFAULT '',
    contact         TEXT NOT NULL DEFAULT '',
    stage           TEXT NOT NULL DEFAULT 'new',
    potential       TEXT NOT NULL DEFAULT 'medium',
    channel         TEXT NOT NULL DEFAULT '',
    city            TEXT NOT NULL DEFAULT '',
    note            TEXT NOT NULL DEFAULT '',
    owner_id        INTEGER REFERENCES staff_users(id),
    next_follow_at  DATE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS crm_followups (
    id              SERIAL PRIMARY KEY,
    lead_id         INTEGER NOT NULL REFERENCES crm_leads(id) ON DELETE CASCADE,
    content         TEXT NOT NULL,
    created_by      INTEGER REFERENCES staff_users(id),
    next_at         DATE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS quotes (
    id              SERIAL PRIMARY KEY,
    lead_id         INTEGER REFERENCES crm_leads(id) ON DELETE SET NULL,
    product_id      TEXT NOT NULL REFERENCES products(id),
    qty             INTEGER NOT NULL DEFAULT 1,
    unit_price      NUMERIC(12, 2) NOT NULL,
    total           NUMERIC(12, 2) NOT NULL,
    margin_pct      NUMERIC(8, 4),
    status          TEXT NOT NULL DEFAULT 'draft',
    valid_until     DATE,
    terms           TEXT NOT NULL DEFAULT '',
    created_by      INTEGER REFERENCES staff_users(id),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sops (
    id              SERIAL PRIMARY KEY,
    title           TEXT NOT NULL,
    stage           TEXT NOT NULL DEFAULT 'ops',
    steps           TEXT NOT NULL DEFAULT '',
    script          TEXT NOT NULL DEFAULT '',
    notes           TEXT NOT NULL DEFAULT '',
    version         INTEGER NOT NULL DEFAULT 1,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS traffic_daily (
    stat_date       DATE NOT NULL,
    channel         TEXT NOT NULL,
    visits          INTEGER NOT NULL DEFAULT 0,
    orders_count    INTEGER NOT NULL DEFAULT 0,
    gmv             NUMERIC(12, 2) NOT NULL DEFAULT 0,
    PRIMARY KEY (stat_date, channel)
);

CREATE TABLE IF NOT EXISTS alert_rules (
    id              SERIAL PRIMARY KEY,
    name            TEXT NOT NULL,
    metric          TEXT NOT NULL,
    op              TEXT NOT NULL DEFAULT 'lt',
    threshold       NUMERIC(12, 4) NOT NULL,
    enabled         BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS platform_connections (
    id                  SERIAL PRIMARY KEY,
    platform            TEXT NOT NULL UNIQUE,
    shop_name           TEXT NOT NULL DEFAULT '',
    status              TEXT NOT NULL DEFAULT 'disconnected',
    app_key             TEXT NOT NULL DEFAULT '',
    credentials_json    JSONB NOT NULL DEFAULT '{}'::jsonb,
    authorize_state     TEXT,
    last_sync_at        TIMESTAMPTZ,
    last_error          TEXT NOT NULL DEFAULT '',
    created_by          INTEGER REFERENCES staff_users(id),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS platform_sync_logs (
    id              SERIAL PRIMARY KEY,
    platform        TEXT NOT NULL,
    connection_id   INTEGER REFERENCES platform_connections(id) ON DELETE SET NULL,
    status          TEXT NOT NULL,
    message         TEXT NOT NULL DEFAULT '',
    stats_json      JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
