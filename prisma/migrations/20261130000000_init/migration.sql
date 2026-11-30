-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "email" VARCHAR(150) NOT NULL,
    "email_verified" BOOLEAN NOT NULL DEFAULT true,
    "name" TEXT NOT NULL DEFAULT '',
    "image" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "username" VARCHAR(50) NOT NULL,
    "display_username" TEXT,
    "first_name" VARCHAR(100),
    "last_name" VARCHAR(100),
    "contact_email" VARCHAR(150),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "is_admin" BOOLEAN NOT NULL DEFAULT false,
    "auth_source" VARCHAR(10) NOT NULL DEFAULT 'local',
    "signature_data" TEXT,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "session" (
    "id" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ NOT NULL,
    "token" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ip_address" TEXT,
    "user_agent" TEXT,
    "user_id" TEXT NOT NULL,

    CONSTRAINT "session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auth_account" (
    "id" TEXT NOT NULL,
    "account_id" TEXT NOT NULL,
    "provider_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "access_token" TEXT,
    "refresh_token" TEXT,
    "id_token" TEXT,
    "access_token_expires_at" TIMESTAMPTZ,
    "refresh_token_expires_at" TIMESTAMPTZ,
    "scope" TEXT,
    "password" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auth_account_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "verification" (
    "id" TEXT NOT NULL,
    "identifier" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "verification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auth_rate_limits" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "last_request" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "auth_rate_limits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "models" (
    "id" SERIAL NOT NULL,
    "brand" VARCHAR(50),
    "name" VARCHAR(100),
    "category" VARCHAR(50) DEFAULT 'Smartphone',

    CONSTRAINT "models_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "services" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(100),
    "direction" VARCHAR(100),
    "chef_name" VARCHAR(200),
    "chef_email" VARCHAR(150),
    "dga_name" VARCHAR(200),
    "dga_email" VARCHAR(150),
    "notes" TEXT,

    CONSTRAINT "services_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "operators" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(100),
    "website" VARCHAR(150),
    "notes" TEXT,

    CONSTRAINT "operators_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plan_types" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(100),
    "data_limit" VARCHAR(50),
    "notes" TEXT,
    "operator_id" INTEGER,

    CONSTRAINT "plan_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "billing_accounts" (
    "id" SERIAL NOT NULL,
    "account_number" VARCHAR(50),
    "name" VARCHAR(100),
    "notes" TEXT,

    CONSTRAINT "billing_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agents" (
    "id" SERIAL NOT NULL,
    "first_name" VARCHAR(100),
    "last_name" VARCHAR(100),
    "fonction" VARCHAR(150),
    "email" VARCHAR(150),
    "service_id" INTEGER,
    "archived" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "agents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "devices" (
    "id" SERIAL NOT NULL,
    "imei" VARCHAR(50),
    "imei2" VARCHAR(50),
    "serial_number" VARCHAR(100),
    "inventory_label" VARCHAR(100),
    "model_id" INTEGER,
    "status" VARCHAR(20) DEFAULT 'Stock',
    "agent_id" INTEGER,
    "service_id" INTEGER,
    "purchase_date" DATE,
    "mdm" BOOLEAN NOT NULL DEFAULT false,
    "notes" TEXT,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "devices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mobile_lines" (
    "id" SERIAL NOT NULL,
    "phone_number" VARCHAR(20),
    "iccid" VARCHAR(30),
    "pin" VARCHAR(10),
    "pin2" VARCHAR(10),
    "puk" VARCHAR(15),
    "puk2" VARCHAR(15),
    "rio" VARCHAR(20),
    "agent_id" INTEGER,
    "billing_id" INTEGER,
    "plan_id" INTEGER,
    "service_id" INTEGER,
    "device_id" INTEGER,
    "activation_date" DATE,
    "options_details" TEXT,
    "status" VARCHAR(20) DEFAULT 'Active',
    "notes" TEXT,
    "personal_device" BOOLEAN NOT NULL DEFAULT false,
    "sim_vierge" BOOLEAN NOT NULL DEFAULT false,
    "esim" BOOLEAN NOT NULL DEFAULT false,
    "eid" VARCHAR(40),
    "activation_code" TEXT,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mobile_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sim_history" (
    "id" SERIAL NOT NULL,
    "line_id" INTEGER NOT NULL,
    "old_iccid" VARCHAR(30),
    "old_pin" VARCHAR(10),
    "old_puk" VARCHAR(15),
    "new_iccid" VARCHAR(30),
    "new_pin" VARCHAR(10),
    "new_puk" VARCHAR(15),
    "reason" VARCHAR(150),
    "swapped_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "author" VARCHAR(100),

    CONSTRAINT "sim_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "history_logs" (
    "id" SERIAL NOT NULL,
    "entity_type" VARCHAR(20),
    "entity_id" INTEGER,
    "agent_id" INTEGER,
    "action_date" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "action_desc" TEXT,
    "author" VARCHAR(100),

    CONSTRAINT "history_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attachments" (
    "id" SERIAL NOT NULL,
    "entity_type" VARCHAR(20),
    "entity_id" INTEGER,
    "file_name" VARCHAR(255),
    "file_path" VARCHAR(255),
    "uploaded_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "attachments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bons" (
    "id" SERIAL NOT NULL,
    "numero" VARCHAR(20),
    "type" VARCHAR(20) NOT NULL DEFAULT 'remise',
    "agent_id" INTEGER NOT NULL,
    "parent_id" INTEGER,
    "items" TEXT,
    "status" VARCHAR(20) NOT NULL DEFAULT 'pending',
    "cancel_reason" VARCHAR(255),
    "token" VARCHAR(64),
    "expires_at" TIMESTAMPTZ,
    "created_by" VARCHAR(100),
    "dsi_name" VARCHAR(200),
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "signed_at" TIMESTAMPTZ,
    "signer_name" VARCHAR(200),
    "signature_data" TEXT,
    "dsi_signature_data" TEXT,
    "ip" VARCHAR(45),

    CONSTRAINT "bons_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "requests" (
    "id" SERIAL NOT NULL,
    "numero" VARCHAR(20),
    "type" VARCHAR(20) NOT NULL DEFAULT 'attribution',
    "agent_id" INTEGER,
    "agent_name" VARCHAR(200),
    "agent_fonction" VARCHAR(150),
    "agent_email" VARCHAR(150),
    "service_id" INTEGER,
    "service_name" VARCHAR(150),
    "replace_agent" BOOLEAN NOT NULL DEFAULT false,
    "replaced_agent_name" VARCHAR(200),
    "replaced_agent_email" VARCHAR(150),
    "replace_device" BOOLEAN NOT NULL DEFAULT false,
    "replace_motif" VARCHAR(30),
    "motivation" TEXT,
    "requester_name" VARCHAR(200),
    "requester_email" VARCHAR(150),
    "track_token" VARCHAR(64),
    "status" VARCHAR(20) NOT NULL DEFAULT 'a_qualifier',
    "current_step" INTEGER NOT NULL DEFAULT 0,
    "refusal_reason" VARCHAR(255),
    "device_id" INTEGER,
    "line_id" INTEGER,
    "bon_id" INTEGER,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "launched_at" TIMESTAMPTZ,
    "closed_at" TIMESTAMPTZ,
    "delivered_at" TIMESTAMPTZ,

    CONSTRAINT "requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "request_steps" (
    "id" SERIAL NOT NULL,
    "request_id" INTEGER NOT NULL,
    "ordre" INTEGER NOT NULL,
    "label" VARCHAR(100),
    "validator_name" VARCHAR(200),
    "validator_email" VARCHAR(150),
    "token" VARCHAR(64),
    "expires_at" TIMESTAMPTZ,
    "decision" VARCHAR(10),
    "avis" TEXT,
    "decided_at" TIMESTAMPTZ,
    "ip" VARCHAR(45),
    "notified_at" TIMESTAMPTZ,
    "reminded_at" TIMESTAMPTZ,

    CONSTRAINT "request_steps_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "request_circuits" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "steps" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "request_circuits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoices" (
    "id" SERIAL NOT NULL,
    "invoice_number" VARCHAR(20),
    "invoice_type" VARCHAR(10) NOT NULL DEFAULT 'other',
    "billing_account" VARCHAR(30),
    "invoice_date" DATE,
    "period_start" DATE,
    "period_end" DATE,
    "month_key" CHAR(7),
    "total_ht" DECIMAL(12,2),
    "total_ttc" DECIMAL(12,2),
    "nb_lines" INTEGER NOT NULL DEFAULT 0,
    "pdf_path" VARCHAR(255),
    "file_name" VARCHAR(255),
    "imported_by" VARCHAR(100),
    "imported_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoice_lines" (
    "id" SERIAL NOT NULL,
    "invoice_id" INTEGER NOT NULL,
    "month_key" CHAR(7) NOT NULL,
    "billing_account" VARCHAR(30),
    "phone_number" VARCHAR(20) NOT NULL,
    "sfr_user" VARCHAR(190),
    "plan_name" VARCHAR(120),
    "abo_ht" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "conso_ht" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "total_ht" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "calls_count" INTEGER NOT NULL DEFAULT 0,
    "calls_seconds" INTEGER NOT NULL DEFAULT 0,
    "sms_count" INTEGER NOT NULL DEFAULT 0,
    "mms_count" INTEGER NOT NULL DEFAULT 0,
    "data_ko" BIGINT NOT NULL DEFAULT 0,
    "surtaxe_count" INTEGER NOT NULL DEFAULT 0,
    "surtaxe_seconds" INTEGER NOT NULL DEFAULT 0,
    "surtaxe_ht" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "intl_count" INTEGER NOT NULL DEFAULT 0,
    "intl_seconds" INTEGER NOT NULL DEFAULT 0,
    "intl_ht" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "hf_ht" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "catalog_ht" DECIMAL(10,2),
    "remise_pct" DECIMAL(5,2),

    CONSTRAINT "invoice_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoice_devices" (
    "id" SERIAL NOT NULL,
    "invoice_id" INTEGER NOT NULL,
    "label" VARCHAR(190),
    "imei" VARCHAR(50),
    "qty" INTEGER NOT NULL DEFAULT 1,
    "unit_ht" DECIMAL(10,2),
    "total_ht" DECIMAL(10,2),

    CONSTRAINT "invoice_devices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "login_attempts" (
    "id" SERIAL NOT NULL,
    "username" VARCHAR(100),
    "ip" VARCHAR(45),
    "attempted_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "login_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rate_limits" (
    "id" SERIAL NOT NULL,
    "bucket" VARCHAR(40) NOT NULL,
    "ip" VARCHAR(45) NOT NULL,
    "hit_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rate_limits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "settings" (
    "id" SERIAL NOT NULL,
    "setting_key" VARCHAR(50) NOT NULL,
    "setting_value" TEXT,
    "label" VARCHAR(150),

    CONSTRAINT "settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cron_runs" (
    "id" SERIAL NOT NULL,
    "task" VARCHAR(40) NOT NULL,
    "started_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMPTZ,
    "status" VARCHAR(10) NOT NULL,
    "message" TEXT,

    CONSTRAINT "cron_runs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "users_username_key" ON "users"("username");

-- CreateIndex
CREATE UNIQUE INDEX "session_token_key" ON "session"("token");

-- CreateIndex
CREATE INDEX "session_user_id_idx" ON "session"("user_id");

-- CreateIndex
CREATE INDEX "auth_account_user_id_idx" ON "auth_account"("user_id");

-- CreateIndex
CREATE INDEX "verification_identifier_idx" ON "verification"("identifier");

-- CreateIndex
CREATE UNIQUE INDEX "auth_rate_limits_key_key" ON "auth_rate_limits"("key");

-- CreateIndex
CREATE UNIQUE INDEX "devices_imei_key" ON "devices"("imei");

-- CreateIndex
CREATE UNIQUE INDEX "mobile_lines_phone_number_key" ON "mobile_lines"("phone_number");

-- CreateIndex
CREATE INDEX "history_logs_entity_type_entity_id_idx" ON "history_logs"("entity_type", "entity_id");

-- CreateIndex
CREATE INDEX "history_logs_agent_id_idx" ON "history_logs"("agent_id");

-- CreateIndex
CREATE INDEX "attachments_entity_type_entity_id_idx" ON "attachments"("entity_type", "entity_id");

-- CreateIndex
CREATE UNIQUE INDEX "bons_numero_key" ON "bons"("numero");

-- CreateIndex
CREATE UNIQUE INDEX "bons_token_key" ON "bons"("token");

-- CreateIndex
CREATE INDEX "bons_agent_id_idx" ON "bons"("agent_id");

-- CreateIndex
CREATE INDEX "bons_parent_id_idx" ON "bons"("parent_id");

-- CreateIndex
CREATE UNIQUE INDEX "requests_numero_key" ON "requests"("numero");

-- CreateIndex
CREATE UNIQUE INDEX "requests_track_token_key" ON "requests"("track_token");

-- CreateIndex
CREATE INDEX "requests_status_idx" ON "requests"("status");

-- CreateIndex
CREATE INDEX "requests_agent_id_idx" ON "requests"("agent_id");

-- CreateIndex
CREATE UNIQUE INDEX "request_steps_token_key" ON "request_steps"("token");

-- CreateIndex
CREATE INDEX "request_steps_request_id_idx" ON "request_steps"("request_id");

-- CreateIndex
CREATE INDEX "request_steps_validator_email_idx" ON "request_steps"("validator_email");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_invoice_number_key" ON "invoices"("invoice_number");

-- CreateIndex
CREATE INDEX "invoices_month_key_idx" ON "invoices"("month_key");

-- CreateIndex
CREATE INDEX "invoice_lines_phone_number_month_key_idx" ON "invoice_lines"("phone_number", "month_key");

-- CreateIndex
CREATE INDEX "invoice_lines_month_key_idx" ON "invoice_lines"("month_key");

-- CreateIndex
CREATE INDEX "invoice_lines_billing_account_month_key_idx" ON "invoice_lines"("billing_account", "month_key");

-- CreateIndex
CREATE UNIQUE INDEX "uq_invline" ON "invoice_lines"("invoice_id", "phone_number");

-- CreateIndex
CREATE INDEX "invoice_devices_imei_idx" ON "invoice_devices"("imei");

-- CreateIndex
CREATE INDEX "login_attempts_username_attempted_at_idx" ON "login_attempts"("username", "attempted_at");

-- CreateIndex
CREATE INDEX "login_attempts_ip_attempted_at_idx" ON "login_attempts"("ip", "attempted_at");

-- CreateIndex
CREATE INDEX "rate_limits_bucket_ip_hit_at_idx" ON "rate_limits"("bucket", "ip", "hit_at");

-- CreateIndex
CREATE INDEX "rate_limits_hit_at_idx" ON "rate_limits"("hit_at");

-- CreateIndex
CREATE UNIQUE INDEX "settings_setting_key_key" ON "settings"("setting_key");

-- CreateIndex
CREATE INDEX "cron_runs_task_started_at_idx" ON "cron_runs"("task", "started_at");

-- AddForeignKey
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auth_account" ADD CONSTRAINT "auth_account_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_types" ADD CONSTRAINT "plan_types_operator_id_fkey" FOREIGN KEY ("operator_id") REFERENCES "operators"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agents" ADD CONSTRAINT "agents_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "devices" ADD CONSTRAINT "devices_model_id_fkey" FOREIGN KEY ("model_id") REFERENCES "models"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "devices" ADD CONSTRAINT "devices_agent_id_fkey" FOREIGN KEY ("agent_id") REFERENCES "agents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "devices" ADD CONSTRAINT "devices_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mobile_lines" ADD CONSTRAINT "mobile_lines_agent_id_fkey" FOREIGN KEY ("agent_id") REFERENCES "agents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mobile_lines" ADD CONSTRAINT "mobile_lines_billing_id_fkey" FOREIGN KEY ("billing_id") REFERENCES "billing_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mobile_lines" ADD CONSTRAINT "mobile_lines_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "plan_types"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mobile_lines" ADD CONSTRAINT "mobile_lines_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mobile_lines" ADD CONSTRAINT "mobile_lines_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "devices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sim_history" ADD CONSTRAINT "sim_history_line_id_fkey" FOREIGN KEY ("line_id") REFERENCES "mobile_lines"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bons" ADD CONSTRAINT "bons_agent_id_fkey" FOREIGN KEY ("agent_id") REFERENCES "agents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bons" ADD CONSTRAINT "bons_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "bons"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "requests" ADD CONSTRAINT "requests_agent_id_fkey" FOREIGN KEY ("agent_id") REFERENCES "agents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "requests" ADD CONSTRAINT "requests_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "requests" ADD CONSTRAINT "requests_bon_id_fkey" FOREIGN KEY ("bon_id") REFERENCES "bons"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "request_steps" ADD CONSTRAINT "request_steps_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_lines" ADD CONSTRAINT "invoice_lines_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_devices" ADD CONSTRAINT "invoice_devices_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Une seule exécution « en cours » par tâche planifiée (cf. src/server/taches.ts) :
-- une seconde exécution concurrente échoue à l'insertion au lieu de chevaucher la première.
CREATE UNIQUE INDEX "cron_runs_une_en_cours" ON "cron_runs" ("task") WHERE "status" = 'en_cours';
