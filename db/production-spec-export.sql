-- SPEC-export-documents migration. MySQL 5.7, phpMyAdmin, run in ONE submission (uses @s). Backup first.
-- Re-runnable: every ALTER is guarded through information_schema. Additive only. No Persian literals.
-- Select the porterra-lite database before running.
-- PRECONDITION: the Documents tables must already exist; if the first result says ERROR, stop.
SELECT IF(COUNT(*)=0,'ERROR: Documents tables missing','ok') AS precondition FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='attachments';

INSERT INTO `categories` (`id`, `name`, `is_custom`, `created_at`) VALUES
  ('CAT-documents', CONVERT(UNHEX('D8A7D8B3D986D8A7D8AF') USING utf8mb4), 1, UNIX_TIMESTAMP(NOW()) * 1000)
ON DUPLICATE KEY UPDATE `name` = `name`;

-- ===========================================================================
-- WAVE 0 / PHASE 3 products
-- ===========================================================================
SET @s = IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='products' AND COLUMN_NAME='description')=0,
  'ALTER TABLE `products` ADD COLUMN `description` varchar(255) DEFAULT NULL', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s = IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='products' AND COLUMN_NAME='manufacturer')=0,
  'ALTER TABLE `products` ADD COLUMN `manufacturer` varchar(150) DEFAULT NULL', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s = IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='products' AND COLUMN_NAME='origin')=0,
  'ALTER TABLE `products` ADD COLUMN `origin` varchar(64) DEFAULT NULL', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s = IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='products' AND COLUMN_NAME='packing')=0,
  'ALTER TABLE `products` ADD COLUMN `packing` varchar(64) DEFAULT NULL', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s = IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='products' AND COLUMN_NAME='active')=0,
  'ALTER TABLE `products` ADD COLUMN `active` tinyint(1) NOT NULL DEFAULT 1', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

-- ===========================================================================
-- WAVE 0 / PHASE 4 documents per BOL
-- ===========================================================================
SET @s = IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='attachments' AND COLUMN_NAME='kind' AND COLUMN_TYPE LIKE '%''inspection''%')=0,
  'ALTER TABLE `attachments` MODIFY COLUMN `kind` enum(''logo'',''stamp'',''receipt'',''approved'',''bol'',''ci'',''pl'',''coo'',''insurance'',''inspection'',''other'') COLLATE utf8mb4_unicode_ci NOT NULL', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s = IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='attachments' AND COLUMN_NAME='deleted_at')=0,
  'ALTER TABLE `attachments` ADD COLUMN `deleted_at` bigint(20) DEFAULT NULL', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s = IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='attachments' AND COLUMN_NAME='deleted_by')=0,
  'ALTER TABLE `attachments` ADD COLUMN `deleted_by` varchar(64) DEFAULT NULL', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s = IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='attachments' AND INDEX_NAME='idx_attachments_owner')=0,
  'ALTER TABLE `attachments` ADD KEY `idx_attachments_owner` (`owner`,`owner_id`,`kind`)', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s = IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='attachments' AND INDEX_NAME='uq_attachments_owner_kind')>0,
  'ALTER TABLE `attachments` DROP INDEX `uq_attachments_owner_kind`', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s = IF((SELECT CHARACTER_MAXIMUM_LENGTH FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='attachments' AND COLUMN_NAME='mime')<100,
  'ALTER TABLE `attachments` MODIFY COLUMN `mime` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s = IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='bols' AND COLUMN_NAME='quantity')=0,
  'ALTER TABLE `bols` ADD COLUMN `quantity` decimal(16,3) DEFAULT NULL', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

-- ===========================================================================
-- WAVE 0 / PHASE 5 CI/PL forms
-- ===========================================================================
SET @s = IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='bols' AND COLUMN_NAME='docs')=0,
  'ALTER TABLE `bols` ADD COLUMN `docs` json DEFAULT NULL', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s = IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='bols' AND INDEX_NAME='idx_bols_ci_no')=0,
  'ALTER TABLE `bols` ADD KEY `idx_bols_ci_no` (`ci_no`)', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s = IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='bols' AND INDEX_NAME='idx_bols_pl_no')=0,
  'ALTER TABLE `bols` ADD KEY `idx_bols_pl_no` (`pl_no`)', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s = IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='consignees' AND COLUMN_NAME='phone')=0,
  'ALTER TABLE `consignees` ADD COLUMN `phone` varchar(32) DEFAULT NULL', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s = IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='consignees' AND COLUMN_NAME='commercial_code')=0,
  'ALTER TABLE `consignees` ADD COLUMN `commercial_code` varchar(64) DEFAULT NULL', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s = IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='proformas' AND COLUMN_NAME='consignee_phone')=0,
  'ALTER TABLE `proformas` ADD COLUMN `consignee_phone` varchar(32) DEFAULT NULL', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s = IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='proformas' AND COLUMN_NAME='consignee_commercial_code')=0,
  'ALTER TABLE `proformas` ADD COLUMN `consignee_commercial_code` varchar(64) DEFAULT NULL', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

-- ===========================================================================
-- WAVE 0 / PHASE 6 payment schedule
-- ===========================================================================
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

SET @s = IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='payments' AND COLUMN_NAME='instalment_id')=0,
  'ALTER TABLE `payments` ADD COLUMN `instalment_id` varchar(40) DEFAULT NULL', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s = IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='payments' AND INDEX_NAME='idx_payments_instalment')=0,
  'ALTER TABLE `payments` ADD KEY `idx_payments_instalment` (`instalment_id`)', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

-- ===========================================================================
-- Verification: every row below should return the expected count
-- ===========================================================================
SELECT 'products new columns (expect 5)' AS chk, COUNT(*) AS n FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='products' AND COLUMN_NAME IN ('description','manufacturer','origin','packing','active');
SELECT 'attachments new columns (expect 2)' AS chk, COUNT(*) AS n FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='attachments' AND COLUMN_NAME IN ('deleted_at','deleted_by');
SELECT 'attachments unique key gone (expect 0)' AS chk, COUNT(*) AS n FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='attachments' AND INDEX_NAME='uq_attachments_owner_kind';
SELECT 'bols new columns (expect 2)' AS chk, COUNT(*) AS n FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='bols' AND COLUMN_NAME IN ('quantity','docs');
SELECT 'consignee + proforma phone/code columns (expect 4)' AS chk, COUNT(*) AS n FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA=DATABASE() AND ((TABLE_NAME='consignees' AND COLUMN_NAME IN ('phone','commercial_code')) OR (TABLE_NAME='proformas' AND COLUMN_NAME IN ('consignee_phone','consignee_commercial_code')));
SELECT 'new tables (expect 1)' AS chk, COUNT(*) AS n FROM information_schema.TABLES
  WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='proforma_dues';
SELECT 'payments.instalment_id (expect 1)' AS chk, COUNT(*) AS n FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='payments' AND COLUMN_NAME='instalment_id';

-- ===========================================================================
-- ROLLBACK (lossless for existing data; run only if you must undo, in one submission)
-- Deleting extra attachment rows of the new kinds first is required before restoring the unique key.
-- ===========================================================================
-- DROP TABLE IF EXISTS `proforma_dues`;
-- ALTER TABLE `payments` DROP INDEX `idx_payments_instalment`, DROP COLUMN `instalment_id`;
-- ALTER TABLE `proformas` DROP COLUMN `consignee_phone`, DROP COLUMN `consignee_commercial_code`;
-- ALTER TABLE `consignees` DROP COLUMN `phone`, DROP COLUMN `commercial_code`;
-- ALTER TABLE `bols` DROP INDEX `idx_bols_ci_no`, DROP INDEX `idx_bols_pl_no`, DROP COLUMN `docs`, DROP COLUMN `quantity`;
-- DELETE FROM `attachments` WHERE `kind` IN ('ci','pl','coo','insurance','inspection','other');
-- ALTER TABLE `attachments` MODIFY COLUMN `kind` enum('logo','stamp','receipt','approved','bol') COLLATE utf8mb4_unicode_ci NOT NULL;
-- ALTER TABLE `attachments` MODIFY COLUMN `mime` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL;
-- ALTER TABLE `attachments` DROP INDEX `idx_attachments_owner`, DROP COLUMN `deleted_at`, DROP COLUMN `deleted_by`, ADD UNIQUE KEY `uq_attachments_owner_kind` (`owner`,`owner_id`,`kind`);
-- ALTER TABLE `products` DROP COLUMN `description`, DROP COLUMN `manufacturer`, DROP COLUMN `origin`, DROP COLUMN `packing`, DROP COLUMN `active`;
