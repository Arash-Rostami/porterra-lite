-- porterra-lite — Documents workspace, production migration (MySQL 5.7.8+)
-- Run the WHOLE file in ONE phpMyAdmin submission (SQL tab, database selected). Backup first.
-- Re-runnable: tables use IF NOT EXISTS, every ALTER is guarded through information_schema.

-- ---------------------------------------------------------------------------
-- 1. Pre-checks (read-only)
-- ---------------------------------------------------------------------------
-- Needs 5.7.8 or newer (json column)
SELECT VERSION() AS version;
-- Must be the production database
SELECT DATABASE() AS db;
-- Value must be >= 8388608 (16777216 recommended); set in the DB panel, not here
SHOW VARIABLES LIKE 'max_allowed_packet';
-- Collation of the text columns the new data is compared/joined with. The new tables and added columns use utf8mb4_unicode_ci;
-- expect utf8mb4_unicode_ci here too. A different collation on the old tables (e.g. utf8mb4_general_ci) is acceptable, but note it down before continuing.
SELECT TABLE_NAME, COLUMN_NAME, COLLATION_NAME FROM information_schema.COLUMNS
 WHERE TABLE_SCHEMA = DATABASE()
   AND ((TABLE_NAME = 'users' AND COLUMN_NAME IN ('username','agent_code','display_name'))
     OR (TABLE_NAME = 'products' AND COLUMN_NAME = 'name')
     OR (TABLE_NAME = 'reminders' AND COLUMN_NAME = 'for_agent')
     OR (TABLE_NAME = 'customer_activity' AND COLUMN_NAME = 'company_key')
     OR (TABLE_NAME = 'categories' AND COLUMN_NAME = 'name'));
-- Documents tables already present
SELECT TABLE_NAME FROM information_schema.TABLES
 WHERE TABLE_SCHEMA = DATABASE()
   AND TABLE_NAME IN ('issuers','consignees','proformas','proforma_items','payments','bols','attachments','presets');
-- Added columns already present
SELECT TABLE_NAME, COLUMN_NAME, COLUMN_TYPE FROM information_schema.COLUMNS
 WHERE TABLE_SCHEMA = DATABASE()
   AND ((TABLE_NAME = 'users' AND COLUMN_NAME = 'access')
     OR (TABLE_NAME = 'products' AND COLUMN_NAME IN ('unit','hs'))
     OR (TABLE_NAME IN ('customer_activity','reminders') AND COLUMN_NAME = 'ref'));
-- Added indexes already present
SELECT DISTINCT TABLE_NAME, INDEX_NAME FROM information_schema.STATISTICS
 WHERE TABLE_SCHEMA = DATABASE()
   AND INDEX_NAME IN ('idx_activity_ref','idx_reminders_ref','idx_proformas_arrival','idx_bols_shipped');
-- Row counts
SELECT (SELECT COUNT(*) FROM users) AS users_rows, (SELECT COUNT(*) FROM products) AS products_rows;

-- ---------------------------------------------------------------------------
-- 2. New tables (FK order)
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
  PRIMARY KEY (`id`),
  KEY `idx_payments_proforma` (`proforma_id`),
  KEY `idx_payments_date` (`date`),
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
  PRIMARY KEY (`id`),
  KEY `idx_bols_proforma` (`proforma_id`),
  KEY `idx_bols_arrival` (`arrival`),
  KEY `idx_bols_shipped` (`shipped`),
  KEY `idx_bols_status` (`status`),
  CONSTRAINT `fk_bols_proforma` FOREIGN KEY (`proforma_id`) REFERENCES `proformas` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `attachments` (
  `id`         varchar(40)  NOT NULL,
  `owner`      enum('issuer','proforma','payment','bol') NOT NULL,
  `owner_id`   varchar(40)  NOT NULL,
  `kind`       enum('logo','stamp','receipt','approved','bol') NOT NULL,
  `name`       varchar(255) NOT NULL,
  `mime`       varchar(64)  NOT NULL,
  `size`       int(11)      NOT NULL,
  `data`       mediumblob   NOT NULL,
  `created_by` varchar(64)  DEFAULT NULL,
  `created_at` bigint(20)   NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_attachments_owner_kind` (`owner`,`owner_id`,`kind`)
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

-- ---------------------------------------------------------------------------
-- 3. Guarded ALTERs on existing tables
-- ---------------------------------------------------------------------------
-- users.access
SET @s = IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='users' AND COLUMN_NAME='access')=0,
  'ALTER TABLE `users` ADD COLUMN `access` enum(''crm'',''documents'',''both'') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT ''crm'' AFTER `role`', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

-- products.unit
SET @s = IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='products' AND COLUMN_NAME='unit')=0,
  'ALTER TABLE `products` ADD COLUMN `unit` varchar(10) COLLATE utf8mb4_unicode_ci DEFAULT NULL', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

-- products.hs
SET @s = IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='products' AND COLUMN_NAME='hs')=0,
  'ALTER TABLE `products` ADD COLUMN `hs` varchar(16) COLLATE utf8mb4_unicode_ci DEFAULT NULL', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

-- customer_activity.ref
SET @s = IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='customer_activity' AND COLUMN_NAME='ref')=0,
  'ALTER TABLE `customer_activity` ADD COLUMN `ref` varchar(40) COLLATE utf8mb4_unicode_ci DEFAULT NULL', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

-- idx_activity_ref
SET @s = IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='customer_activity' AND INDEX_NAME='idx_activity_ref')=0,
  'ALTER TABLE `customer_activity` ADD KEY `idx_activity_ref` (`ref`,`ts`)', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

-- reminders.ref
SET @s = IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='reminders' AND COLUMN_NAME='ref')=0,
  'ALTER TABLE `reminders` ADD COLUMN `ref` varchar(40) COLLATE utf8mb4_unicode_ci DEFAULT NULL', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

-- idx_reminders_ref
SET @s = IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='reminders' AND INDEX_NAME='idx_reminders_ref')=0,
  'ALTER TABLE `reminders` ADD KEY `idx_reminders_ref` (`ref`)', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

-- Late additions, in case an earlier partial run created older shapes
-- idx_proformas_arrival
SET @s = IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='proformas' AND INDEX_NAME='idx_proformas_arrival')=0,
  'ALTER TABLE `proformas` ADD KEY `idx_proformas_arrival` (`arrival`)', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

-- idx_bols_shipped
SET @s = IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='bols' AND INDEX_NAME='idx_bols_shipped')=0,
  'ALTER TABLE `bols` ADD KEY `idx_bols_shipped` (`shipped`)', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

-- bols.ci_date
SET @s = IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='bols' AND COLUMN_NAME='ci_date')=0,
  'ALTER TABLE `bols` ADD COLUMN `ci_date` date DEFAULT NULL AFTER `pl_no`', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

-- bols.pl_date
SET @s = IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='bols' AND COLUMN_NAME='pl_date')=0,
  'ALTER TABLE `bols` ADD COLUMN `pl_date` date DEFAULT NULL AFTER `ci_date`', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

-- presets.owner
SET @s = IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='presets' AND COLUMN_NAME='owner')=0,
  'ALTER TABLE `presets` ADD COLUMN `owner` varchar(64) NOT NULL DEFAULT '''' AFTER `kind`',
  IF((SELECT CHARACTER_MAXIMUM_LENGTH FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='presets' AND COLUMN_NAME='owner')<64,
    'ALTER TABLE `presets` MODIFY `owner` varchar(64) NOT NULL DEFAULT ''''', 'SELECT 1'));
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

-- 64-char widenings (only when the current width is smaller)
SET @s = IF((SELECT CHARACTER_MAXIMUM_LENGTH FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='proformas' AND COLUMN_NAME='decided_by')<64,
  'ALTER TABLE `proformas` MODIFY `decided_by` varchar(64) DEFAULT NULL', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s = IF((SELECT CHARACTER_MAXIMUM_LENGTH FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='proformas' AND COLUMN_NAME='issued_by')<64,
  'ALTER TABLE `proformas` MODIFY `issued_by` varchar(64) DEFAULT NULL', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s = IF((SELECT CHARACTER_MAXIMUM_LENGTH FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='proformas' AND COLUMN_NAME='expert')<64,
  'ALTER TABLE `proformas` MODIFY `expert` varchar(64) DEFAULT NULL', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s = IF((SELECT CHARACTER_MAXIMUM_LENGTH FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='attachments' AND COLUMN_NAME='created_by')<64,
  'ALTER TABLE `attachments` MODIFY `created_by` varchar(64) DEFAULT NULL', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s = IF((SELECT CHARACTER_MAXIMUM_LENGTH FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='payments' AND COLUMN_NAME='recorded_by')<64,
  'ALTER TABLE `payments` MODIFY `recorded_by` varchar(64) DEFAULT NULL', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s = IF((SELECT CHARACTER_MAXIMUM_LENGTH FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='bols' AND COLUMN_NAME='draft_approved_by')<64,
  'ALTER TABLE `bols` MODIFY `draft_approved_by` varchar(64) DEFAULT NULL', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

-- ---------------------------------------------------------------------------
-- 4. Verification (expected result next to each query)
-- ---------------------------------------------------------------------------
-- Expect 8 rows
SELECT TABLE_NAME FROM information_schema.TABLES
 WHERE TABLE_SCHEMA = DATABASE()
   AND TABLE_NAME IN ('issuers','consignees','proformas','proforma_items','payments','bols','attachments','presets');
-- Expect 5 rows: users.access, products.unit, products.hs, customer_activity.ref, reminders.ref
SELECT TABLE_NAME, COLUMN_NAME, COLUMN_TYPE FROM information_schema.COLUMNS
 WHERE TABLE_SCHEMA = DATABASE()
   AND ((TABLE_NAME = 'users' AND COLUMN_NAME = 'access')
     OR (TABLE_NAME = 'products' AND COLUMN_NAME IN ('unit','hs'))
     OR (TABLE_NAME IN ('customer_activity','reminders') AND COLUMN_NAME = 'ref'));
-- Expect 4 rows: idx_activity_ref, idx_reminders_ref, idx_proformas_arrival, idx_bols_shipped
SELECT DISTINCT TABLE_NAME, INDEX_NAME FROM information_schema.STATISTICS
 WHERE TABLE_SCHEMA = DATABASE()
   AND INDEX_NAME IN ('idx_activity_ref','idx_reminders_ref','idx_proformas_arrival','idx_bols_shipped');
-- Expect 5 rows
SELECT CONSTRAINT_NAME FROM information_schema.REFERENTIAL_CONSTRAINTS
 WHERE CONSTRAINT_SCHEMA = DATABASE()
   AND CONSTRAINT_NAME IN ('fk_proformas_issuer','fk_proformas_consignee','fk_items_proforma','fk_payments_proforma','fk_bols_proforma');
-- First run: one row, crm = number of users (every existing user stays on CRM only).
-- Re-run after access was granted: one row per access value in use (crm / documents / both) -- that is correct, not an error.
SELECT access, COUNT(*) AS n FROM users GROUP BY access;

-- ---------------------------------------------------------------------------
-- 5. Manual steps around this script
-- ---------------------------------------------------------------------------
-- Before: run the whole file in ONE submission (session variable @s lives per submission), with a verified backup.
-- After 1. Deploy the new code only after the verification results match.
-- After 2. Give each user their access (CRM / Documents / Both) in the Users screen (admin/developer always have both).
-- After 3. No presets seed row is needed: defaults come from mergeSettings.
