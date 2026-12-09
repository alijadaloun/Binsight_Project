-- ============================================================
-- BinSight: migrate sensor_readings (keeps all existing rows)
--   + cluster_id column (filled from bins, kept consistent by a FK)
--   + smoke_detected column (ThingSpeak field2 is now 0/1)
--   + index for "latest reading per bin" queries
-- Run once:  mysql -u root -p binsightdb < migrate_sensor_readings.sql
-- Backup first: mysqldump -u root -p binsightdb > binsight_backup.sql
-- ============================================================

USE binsightdb;

-- 1. New columns
ALTER TABLE sensor_readings
    ADD COLUMN cluster_id VARCHAR(50) NULL AFTER bin_id,
    ADD COLUMN smoke_detected TINYINT(1) NULL AFTER fill_level_percentage;

-- 2. Fill cluster_id for the existing rows from the bins table
UPDATE sensor_readings sr
JOIN bins b ON b.bin_id = sr.bin_id
SET sr.cluster_id = b.cluster_id
WHERE sr.cluster_id IS NULL;

-- 3. Make it required, and guarantee (bin_id, cluster_id) always matches the bins table
ALTER TABLE bins
    ADD UNIQUE KEY uq_bins_bin_cluster (bin_id, cluster_id);

ALTER TABLE sensor_readings
    MODIFY cluster_id VARCHAR(50) NOT NULL,
    ADD CONSTRAINT fk_sensor_readings_bin_cluster
        FOREIGN KEY (bin_id, cluster_id)
        REFERENCES bins (bin_id, cluster_id),
    ADD INDEX idx_sensor_readings_bin_time (bin_id, timestamp);

-- 4. Check
SELECT id, cluster_id, bin_id, fill_level_percentage,
       smoke_detected, tilt_angle, timestamp
FROM sensor_readings
ORDER BY timestamp DESC
LIMIT 10;
