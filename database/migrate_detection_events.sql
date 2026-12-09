-- ============================================================
-- BinSight: migrate detection_events for the ThingSpeak camera channel
--   + thingspeak_entry_id (UNIQUE): each sync re-reads the same feed entries,
--     so the entry id stops the same event from being stored twice
--   + objects_detected: ThingSpeak field5
--   + idx_det_camera_time for the Cameras page event list
-- Keeps all existing rows (both new columns are NULL for them).
-- Run once:  mysql -u root -p binsightdb < migrate_detection_events.sql
-- Backup first: mysqldump -u root -p binsightdb > binsight_backup.sql
-- ============================================================

USE binsightdb;

-- 1. The camera -> cluster foreign key must exist (binsight_db.sql creates it).
--    If this returns no rows, run:
--    ALTER TABLE cameras ADD CONSTRAINT fk_cameras_cluster
--        FOREIGN KEY (cluster_id) REFERENCES bin_clusters(cluster_id);
SELECT CONSTRAINT_NAME, REFERENCED_TABLE_NAME
FROM information_schema.KEY_COLUMN_USAGE
WHERE TABLE_SCHEMA = DATABASE()
  AND TABLE_NAME = 'cameras'
  AND REFERENCED_TABLE_NAME IS NOT NULL;

-- 2. New columns
ALTER TABLE detection_events
    ADD COLUMN thingspeak_entry_id INT NULL UNIQUE,
    ADD COLUMN objects_detected INT NULL;

-- 3. The Cameras page lists one camera's events, newest first.
CREATE INDEX idx_det_camera_time ON detection_events (camera_id, timestamp);

-- 4. Before the demo, remove the sample events (keep a backup if they matter):
-- DELETE FROM detection_events;

-- 5. Check
SELECT event_id, camera_id, event_type, confidence, objects_detected,
       thingspeak_entry_id, timestamp, snapshot
FROM detection_events
ORDER BY timestamp DESC
LIMIT 10;
