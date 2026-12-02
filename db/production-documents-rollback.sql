-- DESTROYS ALL DOCUMENTS DATA (proformas, payments, BOLs, attachments, saved document copies and their view log, presets, issuers, proforma comments/reminders/notifications, products imported under the Documents category) and the access/unit/hs/ref columns. A verified backup must exist. Run in ONE phpMyAdmin submission.
-- ORDER: redeploy the PREVIOUS build FIRST, then run this file (the new build selects users.access by name and fails on every request once it is gone).
-- Users with access='documents' (and role not admin/developer) are DEACTIVATED (active=0) before the column is dropped, so they do not become full-scope CRM users; re-enable them by hand if wanted. 'both' users keep CRM access.

-- Saved server copies (Stage 4): their files live on disk, NOT in the database — after this script delete every uploads/documents/gen-* file by hand (see SERVER_CONFIG.md)
DROP TABLE IF EXISTS `generated_doc_views`;
DROP TABLE IF EXISTS `generated_docs`;

-- Documents tables, children first
DROP TABLE IF EXISTS `presets`;
DROP TABLE IF EXISTS `attachments`;
DROP TABLE IF EXISTS `bols`;
DROP TABLE IF EXISTS `payments`;
DROP TABLE IF EXISTS `proforma_items`;
DROP TABLE IF EXISTS `proformas`;
DROP TABLE IF EXISTS `consignees`;
DROP TABLE IF EXISTS `issuers`;

-- Documents rows that live in shared CRM tables (removed before their ref columns disappear, so they never turn into CRM rows)
SET @s = IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='reminders' AND COLUMN_NAME='ref')>0,
  'DELETE FROM `reminders` WHERE `ref` IS NOT NULL', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s = IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='customer_activity' AND COLUMN_NAME='ref')>0,
  'UPDATE `customer_activity` SET `ref` = NULL WHERE `ref` IS NOT NULL AND `type` = ''message''', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s = IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='customer_activity' AND COLUMN_NAME='ref')>0,
  'DELETE FROM `customer_activity` WHERE `ref` IS NOT NULL AND `type` <> ''message''', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

DELETE FROM `notifications` WHERE `type` = 'proforma';

-- Documents chat cannot survive a rollback to a build that has no channel filter (it would appear in the CRM messenger)
DELETE FROM `customer_activity` WHERE `company_key` = '#documents';
-- Same for its mention notifications (they would appear in the CRM bell)
DELETE FROM `notifications` WHERE `type` = 'mention' AND `cust_key` = '#documents';

DELETE FROM `products` WHERE `category_id` = 'CAT-documents';
DELETE FROM `categories` WHERE `id` = 'CAT-documents';

-- reminders.ref + index
SET @s = IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='reminders' AND INDEX_NAME='idx_reminders_ref')>0,
  'ALTER TABLE `reminders` DROP KEY `idx_reminders_ref`', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s = IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='reminders' AND COLUMN_NAME='ref')>0,
  'ALTER TABLE `reminders` DROP COLUMN `ref`', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

-- customer_activity.ref + index
SET @s = IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='customer_activity' AND INDEX_NAME='idx_activity_ref')>0,
  'ALTER TABLE `customer_activity` DROP KEY `idx_activity_ref`', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s = IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='customer_activity' AND COLUMN_NAME='ref')>0,
  'ALTER TABLE `customer_activity` DROP COLUMN `ref`', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

-- products.unit / products.hs
SET @s = IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='products' AND COLUMN_NAME='unit')>0,
  'ALTER TABLE `products` DROP COLUMN `unit`', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s = IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='products' AND COLUMN_NAME='hs')>0,
  'ALTER TABLE `products` DROP COLUMN `hs`', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

-- users.access (documents-only users are deactivated first)
SET @s = IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='users' AND COLUMN_NAME='access')>0,
  'UPDATE `users` SET `active`=0 WHERE `access`=''documents'' AND `role` NOT IN (''admin'',''developer'')', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s = IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='users' AND COLUMN_NAME='access')>0,
  'ALTER TABLE `users` DROP COLUMN `access`', 'SELECT 1');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

-- Expect 0 rows
SELECT TABLE_NAME, COLUMN_NAME FROM information_schema.COLUMNS
 WHERE TABLE_SCHEMA = DATABASE()
   AND ((TABLE_NAME = 'users' AND COLUMN_NAME = 'access')
     OR (TABLE_NAME = 'products' AND COLUMN_NAME IN ('unit','hs'))
     OR (TABLE_NAME IN ('customer_activity','reminders') AND COLUMN_NAME = 'ref'));
