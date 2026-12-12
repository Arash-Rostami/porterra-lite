-- porterra-lite — full schema, current state
--
-- Source of truth for a fresh database. Generated from `SHOW CREATE TABLE` against
-- the live dev database on 2026-08-20, plus the category foreign keys documented as
-- the intended design (see note below and db/README.md's "Migration history" section).
--
-- Applied automatically by `docker compose up -d` (see docker-compose.yml, which
-- mounts this file into MySQL's /docker-entrypoint-initdb.d/). To apply manually
-- against an existing MySQL 5.7.8+ server (production and dev run 5.7; the JSON column needs 5.7.8+) instead: select/create the `porterra-lite`
-- database, then run this whole file (phpMyAdmin: Import, or `mysql < db/schema.sql`).
--
-- See db/README.md for the full setup walkthrough.

CREATE DATABASE IF NOT EXISTS `porterra-lite` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE `porterra-lite`;

-- ---------------------------------------------------------------------------
-- categories — lookup table for products.category_id / contacts.category_id
-- ---------------------------------------------------------------------------
-- COLLATE is explicit here (unlike the live dev DB's `categories` table, which
-- has none and so inherits the server's charset-default collation) because it
-- must match `contacts`/`products`.category_id's collation exactly for the FKs
-- below to succeed — a plain `DEFAULT CHARSET=utf8mb4` with no COLLATE is what
-- silently blocked those FKs from ever being added on the live dev DB.
CREATE TABLE IF NOT EXISTS `categories` (
  `id`         varchar(40)  COLLATE utf8mb4_unicode_ci NOT NULL,
  `name`       varchar(150) COLLATE utf8mb4_unicode_ci NOT NULL,
  `is_custom`  tinyint(4)   NOT NULL DEFAULT '1',
  `created_at` bigint(20)   NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_categories_name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- contacts — the "leads" table (app layer calls these leads; the physical
-- MySQL table is `contacts` and was deliberately never renamed — see
-- src/lib/CLAUDE.md's `queries.js` section).
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `contacts` (
  `id`                 varchar(40)  COLLATE utf8mb4_unicode_ci NOT NULL,
  `converted`          tinyint(1)   NOT NULL DEFAULT '0',
  `coordinator`        varchar(32)  COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `company`            varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name`               varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `phone`              varchar(128) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'concatenated multi-number lists; max observed 39 chars',
  `product`            text         COLLATE utf8mb4_unicode_ci COMMENT 'free-form product lists; max observed 539 chars',
  `category`           varchar(64)  COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'legacy free-text field, retained but no longer read/written by the app — see category_id',
  `category_id`        varchar(40)  COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `source`             varchar(64)  COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `date`               varchar(10)  COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'dd.mm.yyyy — canonical app format',
  `contact_date`       date GENERATED ALWAYS AS (str_to_date(nullif(`date`,''),'%d.%m.%Y')) STORED,
  `price`              varchar(64)  COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `result`             varchar(64)  COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `priority`           varchar(32)  COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `temperature`        varchar(10)  COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'manual lead-temperature override: hot|warm|cold; NULL = automatic',
  `notes`              text         COLLATE utf8mb4_unicode_ci,
  `deactivate_reason`  varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `quote_price`        varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `quote_price_type`   varchar(50)  COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `quote_terms`        text         COLLATE utf8mb4_unicode_ci,
  `quote_price_date`   varchar(10)  COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `quote_result`       varchar(10)  COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `quote_result_date`  varchar(10)  COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `quote_fail_reason`  varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_contacts_company` (`company`),
  KEY `idx_contacts_coordinator` (`coordinator`),
  KEY `idx_contacts_category` (`category`),
  KEY `idx_contacts_source` (`source`),
  KEY `idx_contacts_contact_date` (`contact_date`),
  KEY `idx_contacts_coord_date` (`coordinator`,`contact_date`),
  KEY `idx_contacts_company_date` (`company`,`contact_date`),
  KEY `idx_contacts_result` (`result`),
  KEY `idx_contacts_quote_open` (`result`,`quote_result`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- customer_activity — comments + changelog entries, merged per-company feed
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `customer_activity` (
  `id`          varchar(40) COLLATE utf8mb4_unicode_ci NOT NULL,
  `company_key` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `type`        enum('comment','change','message') COLLATE utf8mb4_unicode_ci NOT NULL,
  `ts`          bigint(20) NOT NULL,
  `author`      varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `text`        text COLLATE utf8mb4_unicode_ci NOT NULL,
  `ref`         varchar(40)  COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_activity_company` (`company_key`),
  KEY `idx_activity_ts` (`ts`),
  KEY `idx_activity_type_ts` (`type`,`ts`),
  KEY `idx_activity_company_ts` (`company_key`,`ts`),
  KEY `idx_activity_ref` (`ref`,`ts`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- products
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `products` (
  `id`          varchar(40)  COLLATE utf8mb4_unicode_ci NOT NULL,
  `name`        varchar(150) COLLATE utf8mb4_unicode_ci NOT NULL,
  `category`    varchar(50)  COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'legacy free-text field, write-synced from category_id on every save — see src/lib/CLAUDE.md',
  `category_id` varchar(40)  COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `is_custom`   tinyint(1)   NOT NULL DEFAULT '1',
  `created_at`  bigint(20)   NOT NULL,
  `unit`        varchar(10)  COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `hs`          varchar(16)  COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `description` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `manufacturer` varchar(150) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `origin`      varchar(64)  COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `packing`     varchar(64)  COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `active`      tinyint(1)   NOT NULL DEFAULT '1',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_products_name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- reminders
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `reminders` (
  `id`         varchar(40)  COLLATE utf8mb4_unicode_ci NOT NULL,
  `cust_key`   varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `company`    varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `due_date`   varchar(10)  COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'yyyy-mm-dd (from <input type=date>)',
  `due_time`   varchar(8)   COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `for_agent`  varchar(32)  COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `text`       text         COLLATE utf8mb4_unicode_ci,
  `created_at` bigint(20)   DEFAULT NULL,
  `done`       tinyint(1)   NOT NULL DEFAULT '0',
  `ref`        varchar(40)  COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_reminders_done_due` (`done`,`due_date`),
  KEY `idx_reminders_cust` (`cust_key`),
  KEY `idx_reminders_foragent` (`for_agent`),
  KEY `idx_reminders_ref` (`ref`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- notifications — persistent per-agent notifications (new comment on your
-- company, quote priced/resolved by someone else, lead reassigned to you).
-- Separate from `reminders` (due-date follow-ups) — see src/lib/CLAUDE.md.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `notifications` (
  `id`         varchar(40)  COLLATE utf8mb4_unicode_ci NOT NULL,
  `for_agent`  varchar(32)  COLLATE utf8mb4_unicode_ci NOT NULL,
  `type`       varchar(32)  COLLATE utf8mb4_unicode_ci NOT NULL,
  `cust_key`   varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `company`    varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `text`       text         COLLATE utf8mb4_unicode_ci,
  `created_at` bigint(20)   DEFAULT NULL,
  `is_read`    tinyint(1)   NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`),
  KEY `idx_notifications_agent_read` (`for_agent`,`is_read`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- users
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `users` (
  `id`               varchar(40)  COLLATE utf8mb4_unicode_ci NOT NULL,
  `username`         varchar(64)  COLLATE utf8mb4_unicode_ci NOT NULL,
  `email`            varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `display_name`     varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `agent_code`       varchar(32)  COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `department`       varchar(150) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `password_cipher`  text         COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'AES-256-GCM, reversible — see src/lib/crypto.js',
  `role`             enum('admin','agent','manager','developer') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'agent',
  `access`           enum('crm','documents','both') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'crm',
  `active`           tinyint(1)   NOT NULL DEFAULT '1',
  `last_login`       bigint(20)   DEFAULT NULL,
  `created_at`       bigint(20)   NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_users_username` (`username`),
  UNIQUE KEY `uq_users_email` (`email`),
  KEY `idx_users_agent_code` (`agent_code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- Documents workspace (export proformas) — see db/README.md
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `issuers` (
  `id`         varchar(40)  NOT NULL,
  `name`       varchar(150) NOT NULL,
  `address`    varchar(500) DEFAULT NULL,
  `short`      varchar(255) DEFAULT NULL,
  `bank`       text,
  `active`     tinyint(1)   NOT NULL DEFAULT '1',
  `created_at` bigint(20)   NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_issuers_name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `consignees` (
  `id`          varchar(40)  NOT NULL,
  `name`        varchar(255) NOT NULL,
  `national_id` varchar(64)  DEFAULT NULL,
  `address`     varchar(500) DEFAULT NULL,
  `postal`      varchar(32)  DEFAULT NULL,
  `email`       varchar(255) DEFAULT NULL,
  `phone`       varchar(32)  DEFAULT NULL,
  `commercial_code` varchar(64) DEFAULT NULL,
  `created_at`  bigint(20)   NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_consignees_name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `proformas` (
  `id`                 varchar(40)   NOT NULL,
  `number`             varchar(64)   NOT NULL,
  `sales_id`           varchar(32)   DEFAULT NULL,
  `issuer_id`          varchar(40)   NOT NULL,
  `issuer_name`        varchar(150)  NOT NULL,
  `issuer_address`     varchar(500)  DEFAULT NULL,
  `buyer`              varchar(255)  NOT NULL,
  `consignee_id`       varchar(40)   DEFAULT NULL,
  `consignee_name`     varchar(255)  DEFAULT NULL,
  `consignee_national_id` varchar(64) DEFAULT NULL,
  `consignee_address`  varchar(500)  DEFAULT NULL,
  `consignee_postal`   varchar(32)   DEFAULT NULL,
  `consignee_email`    varchar(255)  DEFAULT NULL,
  `consignee_phone`    varchar(32)   DEFAULT NULL,
  `consignee_commercial_code` varchar(64) DEFAULT NULL,
  `date`               date          NOT NULL,
  `currency`           char(3)       NOT NULL DEFAULT 'USD',
  `incoterm`           varchar(8)    DEFAULT NULL,
  `transport`          varchar(64)   DEFAULT NULL,
  `destination`        varchar(255)  DEFAULT NULL,
  `supplier`           varchar(150)  DEFAULT NULL,
  `goods`              varchar(500)  DEFAULT NULL,
  `quantity`           varchar(255)  DEFAULT NULL,
  `freight`            decimal(16,2) NOT NULL DEFAULT '0.00',
  `total`              decimal(16,2) NOT NULL DEFAULT '0.00',
  `paid`               decimal(16,2) NOT NULL DEFAULT '0.00',
  `advance_pct`        tinyint(3) unsigned DEFAULT NULL,
  `balance_due`        date          DEFAULT NULL,
  `arrival`            date          DEFAULT NULL,
  `status`             enum('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  `cancelled`          tinyint(1)    NOT NULL DEFAULT '0',
  `contract`           varchar(32)   DEFAULT NULL,
  `shipment`           varchar(32)   DEFAULT NULL,
  `reject_reason`      varchar(500)  DEFAULT NULL,
  `decided_by`         varchar(64)   DEFAULT NULL,
  `decided_at`         bigint(20)    DEFAULT NULL,
  `issued_by`          varchar(64)   DEFAULT NULL,
  `expert`             varchar(64)   DEFAULT NULL,
  `form`               json          DEFAULT NULL,
  `created_at`         bigint(20)    NOT NULL,
  `updated_at`         bigint(20)    NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_proformas_number` (`number`),
  KEY `idx_proformas_status_date` (`status`,`date`),
  KEY `idx_proformas_expert_status` (`expert`,`status`),
  KEY `idx_proformas_buyer_date` (`buyer`,`date`),
  KEY `idx_proformas_issuer` (`issuer_id`),
  KEY `idx_proformas_date` (`date`),
  KEY `idx_proformas_arrival` (`arrival`),
  KEY `fk_proformas_consignee` (`consignee_id`),
  CONSTRAINT `fk_proformas_issuer` FOREIGN KEY (`issuer_id`) REFERENCES `issuers` (`id`) ON DELETE RESTRICT,
  CONSTRAINT `fk_proformas_consignee` FOREIGN KEY (`consignee_id`) REFERENCES `consignees` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `proforma_items` (
  `id`           varchar(40)   NOT NULL,
  `proforma_id`  varchar(40)   NOT NULL,
  `position`     smallint(6)   NOT NULL DEFAULT '0',
  `name`         varchar(150)  NOT NULL,
  `unit`         varchar(10)   DEFAULT NULL,
  `manufacturer` varchar(150)  DEFAULT NULL,
  `grade`        varchar(64)   DEFAULT NULL,
  `origin`       varchar(64)   DEFAULT NULL,
  `hs`           varchar(16)   DEFAULT NULL,
  `quantity`     decimal(16,3) NOT NULL DEFAULT '0.000',
  `price`        decimal(16,4) NOT NULL DEFAULT '0.0000',
  `net_weight`   decimal(16,3) DEFAULT NULL,
  `gross_weight` decimal(16,3) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_items_proforma_pos` (`proforma_id`,`position`),
  CONSTRAINT `fk_items_proforma` FOREIGN KEY (`proforma_id`) REFERENCES `proformas` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `payments` (
  `id`          varchar(40)   NOT NULL,
  `proforma_id` varchar(40)   NOT NULL,
  `date`        date          NOT NULL,
  `amount`      decimal(16,2) NOT NULL,
  `original`    decimal(16,2) DEFAULT NULL,
  `currency`    char(3)       DEFAULT NULL,
  `rate`        decimal(14,6) NOT NULL DEFAULT '1.000000',
  `category`    varchar(32)   DEFAULT NULL,
  `method`      varchar(32)   DEFAULT NULL,
  `place`       varchar(64)   DEFAULT NULL,
  `note`        varchar(255)  DEFAULT NULL,
  `recorded_by` varchar(64)   DEFAULT NULL,
  `created_at`  bigint(20)    NOT NULL,
  `instalment_id` varchar(40) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_payments_proforma` (`proforma_id`),
  KEY `idx_payments_date` (`date`),
  KEY `idx_payments_instalment` (`instalment_id`),
  CONSTRAINT `fk_payments_proforma` FOREIGN KEY (`proforma_id`) REFERENCES `proformas` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `bols` (
  `id`                  varchar(40) NOT NULL,
  `proforma_id`         varchar(40) NOT NULL,
  `number`              varchar(64) DEFAULT NULL,
  `transport`           varchar(64) DEFAULT NULL,
  `shipped`             date        DEFAULT NULL,
  `arrival`             date        DEFAULT NULL,
  `status`              varchar(32) DEFAULT NULL,
  `ci_no`               varchar(64) DEFAULT NULL,
  `pl_no`               varchar(64) DEFAULT NULL,
  `ci_date`             date        DEFAULT NULL,
  `pl_date`             date        DEFAULT NULL,
  `saved`               tinyint(1)  NOT NULL DEFAULT '0',
  `draft_sent_at`       bigint(20)  DEFAULT NULL,
  `draft_approved_at`   bigint(20)  DEFAULT NULL,
  `draft_approved_by`   varchar(64) DEFAULT NULL,
  `quantity`            decimal(16,3) DEFAULT NULL,
  `docs`                json        DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_bols_ci_no` (`ci_no`),
  KEY `idx_bols_pl_no` (`pl_no`),
  KEY `idx_bols_proforma` (`proforma_id`),
  KEY `idx_bols_arrival` (`arrival`),
  KEY `idx_bols_shipped` (`shipped`),
  KEY `idx_bols_status` (`status`),
  CONSTRAINT `fk_bols_proforma` FOREIGN KEY (`proforma_id`) REFERENCES `proformas` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `proforma_dues` (
  `id`          varchar(40)   NOT NULL,
  `proforma_id` varchar(40)   NOT NULL,
  `ins_id`      varchar(40)   NOT NULL,
  `bol_id`      varchar(40)   NOT NULL DEFAULT '',
  `type`        varchar(16)   NOT NULL,
  `due`         date          DEFAULT NULL,
  `amount`      decimal(16,2) NOT NULL DEFAULT '0.00',
  `gap`         decimal(16,2) NOT NULL DEFAULT '0.00',
  `waived`      tinyint(1)    NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`),
  KEY `idx_dues_proforma` (`proforma_id`),
  KEY `idx_dues_due` (`due`),
  CONSTRAINT `fk_dues_proforma` FOREIGN KEY (`proforma_id`) REFERENCES `proformas` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `attachments` (
  `id`         varchar(40)  NOT NULL,
  `owner`      enum('issuer','proforma','payment','bol') NOT NULL,
  `owner_id`   varchar(40)  NOT NULL,
  `kind`       enum('logo','stamp','receipt','approved','bol','ci','pl','coo','insurance','inspection','other') NOT NULL,
  `name`       varchar(255) NOT NULL,
  `mime`       varchar(100) NOT NULL,
  `size`       int(11)      NOT NULL,
  `data`       mediumblob   NOT NULL,
  `created_by` varchar(64)  DEFAULT NULL,
  `created_at` bigint(20)   NOT NULL,
  `deleted_at` bigint(20)   DEFAULT NULL,
  `deleted_by` varchar(64)  DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_attachments_owner` (`owner`,`owner_id`,`kind`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `presets` (
  `id`   varchar(40)  NOT NULL,
  `kind` enum('report','setting') NOT NULL,
  `owner` varchar(64) NOT NULL DEFAULT '',
  `name` varchar(100) NOT NULL,
  `body` text,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_presets_kind_owner_name` (`kind`,`owner`,`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `generated_docs` (
  `id`                varchar(40)  NOT NULL,
  `proforma_id`       varchar(40)  NOT NULL,
  `bol_id`            varchar(40)  NOT NULL DEFAULT '',
  `doc`               enum('pi','ci','pl','bol') NOT NULL,
  `version`           int(10) unsigned NOT NULL,
  `number`            varchar(64)  NOT NULL,
  `name`              varchar(255) NOT NULL,
  `size`              int(11)      NOT NULL,
  `sha256`            char(64)     NOT NULL,
  `source_updated_at` bigint(20)   NOT NULL,
  `created_by`        varchar(64)  DEFAULT NULL,
  `created_by_name`   varchar(255) DEFAULT NULL,
  `created_at`        bigint(20)   NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_gendocs_slot` (`proforma_id`,`doc`,`bol_id`,`version`),
  KEY `idx_gendocs_proforma` (`proforma_id`,`created_at`),
  CONSTRAINT `fk_gendocs_proforma` FOREIGN KEY (`proforma_id`) REFERENCES `proformas` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `generated_doc_views` (
  `id`        bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `doc_id`    varchar(40)  NOT NULL,
  `user_id`   varchar(64)  DEFAULT NULL,
  `user_name` varchar(255) DEFAULT NULL,
  `action`    enum('view','download') NOT NULL,
  `ts`        bigint(20)   NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_gdviews_doc` (`doc_id`,`ts`),
  CONSTRAINT `fk_gdviews_doc` FOREIGN KEY (`doc_id`) REFERENCES `generated_docs` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- Foreign keys — category_id references
--
-- NOTE: this is the intended design (see db/README.md's "Migration history"
-- section for the full story). At the time this file was generated, the FKs
-- had NOT actually been applied to the live dev database — `category_id`
-- columns were populated but unconstrained, blocked by a collation mismatch
-- on `categories` (see the comment above that table's CREATE TABLE, now
-- fixed in this file). Verified working against a scratch database before
-- being committed here.
-- ---------------------------------------------------------------------------
ALTER TABLE `products`
  ADD CONSTRAINT `fk_products_category`
    FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`)
    ON DELETE RESTRICT;

ALTER TABLE `contacts`
  ADD CONSTRAINT `fk_contacts_category`
    FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`)
    ON DELETE RESTRICT;

-- ---------------------------------------------------------------------------
-- Seed data — the 2 base categories every environment ships with.
-- Idempotent: safe to re-run.
-- ---------------------------------------------------------------------------
INSERT INTO `categories` (`id`, `name`, `is_custom`, `created_at`) VALUES
  ('CAT-chempoly', 'Chemical/Polymer', 0, UNIX_TIMESTAMP(NOW()) * 1000),
  ('CAT-solar',    'Solar',           0, UNIX_TIMESTAMP(NOW()) * 1000),
  ('CAT-documents', CONVERT(UNHEX('D8A7D8B3D986D8A7D8AF') USING utf8mb4), 1, UNIX_TIMESTAMP(NOW()) * 1000)
ON DUPLICATE KEY UPDATE `name` = `name`;

-- No seed contacts/products/users — create your first login with
-- `npm run db:create-user` (see db/README.md and the root README).
