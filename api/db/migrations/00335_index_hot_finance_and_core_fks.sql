-- +goose Up
-- Add leading-column foreign-key indexes on high-traffic finance, subscription, and network feed tables.
CREATE INDEX IF NOT EXISTS idx_access_subscriptions_user_id ON access_subscriptions (user_id);
CREATE INDEX IF NOT EXISTS idx_access_subscriptions_plan_id ON access_subscriptions (plan_id);
CREATE INDEX IF NOT EXISTS idx_access_subscriptions_next_plan_id ON access_subscriptions (next_plan_id) WHERE next_plan_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_access_subscriptions_pending_plan_id ON access_subscriptions (pending_plan_id) WHERE pending_plan_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_fin_journals_school_id ON fin_journals (school_id);
CREATE INDEX IF NOT EXISTS idx_fin_journals_created_by ON fin_journals (created_by) WHERE created_by IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_fin_entries_account_id ON fin_entries (account_id);

CREATE INDEX IF NOT EXISTS idx_fin_fee_items_school_id ON fin_fee_items (school_id);
CREATE INDEX IF NOT EXISTS idx_fin_fee_items_term_id ON fin_fee_items (term_id);
CREATE INDEX IF NOT EXISTS idx_fin_fee_items_class_level_id ON fin_fee_items (class_level_id) WHERE class_level_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_fin_invoices_term_id ON fin_invoices (term_id);
CREATE INDEX IF NOT EXISTS idx_fin_invoices_class_id ON fin_invoices (class_id) WHERE class_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fin_invoices_issued_by ON fin_invoices (issued_by) WHERE issued_by IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fin_invoices_journal_id ON fin_invoices (journal_id) WHERE journal_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_fin_invoice_lines_invoice_id ON fin_invoice_lines (invoice_id);
CREATE INDEX IF NOT EXISTS idx_fin_invoice_lines_fee_item_id ON fin_invoice_lines (fee_item_id) WHERE fee_item_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_fin_payments_journal_id ON fin_payments (journal_id) WHERE journal_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fin_payments_reversal_journal_id ON fin_payments (reversal_journal_id) WHERE reversal_journal_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fin_payments_initiated_by ON fin_payments (initiated_by) WHERE initiated_by IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_net_posts_school_id ON net_posts (school_id) WHERE school_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_net_posts_author_id ON net_posts (author_id);
CREATE INDEX IF NOT EXISTS idx_net_posts_author_school_id ON net_posts (author_school_id) WHERE author_school_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_net_posts_class_id ON net_posts (class_id) WHERE class_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_net_posts_banner_media ON net_posts (banner_media) WHERE banner_media IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_net_posts_resource_media ON net_posts (resource_media) WHERE resource_media IS NOT NULL;

-- +goose Down
DROP INDEX IF EXISTS idx_net_posts_resource_media;
DROP INDEX IF EXISTS idx_net_posts_banner_media;
DROP INDEX IF EXISTS idx_net_posts_class_id;
DROP INDEX IF EXISTS idx_net_posts_author_school_id;
DROP INDEX IF EXISTS idx_net_posts_author_id;
DROP INDEX IF EXISTS idx_net_posts_school_id;
DROP INDEX IF EXISTS idx_fin_payments_initiated_by;
DROP INDEX IF EXISTS idx_fin_payments_reversal_journal_id;
DROP INDEX IF EXISTS idx_fin_payments_journal_id;
DROP INDEX IF EXISTS idx_fin_invoice_lines_fee_item_id;
DROP INDEX IF EXISTS idx_fin_invoice_lines_invoice_id;
DROP INDEX IF EXISTS idx_fin_invoices_journal_id;
DROP INDEX IF EXISTS idx_fin_invoices_issued_by;
DROP INDEX IF EXISTS idx_fin_invoices_class_id;
DROP INDEX IF EXISTS idx_fin_invoices_term_id;
DROP INDEX IF EXISTS idx_fin_fee_items_class_level_id;
DROP INDEX IF EXISTS idx_fin_fee_items_term_id;
DROP INDEX IF EXISTS idx_fin_fee_items_school_id;
DROP INDEX IF EXISTS idx_fin_entries_account_id;
DROP INDEX IF EXISTS idx_fin_journals_created_by;
DROP INDEX IF EXISTS idx_fin_journals_school_id;
DROP INDEX IF EXISTS idx_access_subscriptions_pending_plan_id;
DROP INDEX IF EXISTS idx_access_subscriptions_next_plan_id;
DROP INDEX IF EXISTS idx_access_subscriptions_plan_id;
DROP INDEX IF EXISTS idx_access_subscriptions_user_id;
