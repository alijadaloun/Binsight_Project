-- ============================================================
-- BinSight: Amchit Smart Garbage System
-- Database Initialization Script
-- File: binsight_db.sql
-- ============================================================

-- ============================================================
-- 1. CREATE DATABASE
-- ============================================================

CREATE DATABASE IF NOT EXISTS binsightdb;

USE binsightdb;


-- ============================================================
-- 2. DROP TABLES IF THEY ALREADY EXIST
--    Order matters because of foreign-key relationships.
-- ============================================================

DROP TABLE IF EXISTS detection_events;
DROP TABLE IF EXISTS sensor_readings;
DROP TABLE IF EXISTS cameras;
DROP TABLE IF EXISTS bins;
DROP TABLE IF EXISTS bin_clusters;


-- ============================================================
-- 3. CREATE BIN CLUSTERS TABLE
-- One cluster represents a group of nearby bins.
-- Each cluster has:
--   - one geographic location
--   - one GSM communication module
--   - one monitoring camera
-- ============================================================

CREATE TABLE bin_clusters (
    cluster_id VARCHAR(50) PRIMARY KEY,
    location_name VARCHAR(100),
    latitude DECIMAL(10,7),
    longitude DECIMAL(10,7),
    gsm_module_id VARCHAR(50)
);


-- ============================================================
-- 4. CREATE BINS TABLE
-- Each smart bin belongs to one cluster.
-- ============================================================

CREATE TABLE bins (
    bin_id VARCHAR(50) PRIMARY KEY,
    cluster_id VARCHAR(50) NOT NULL,
    status VARCHAR(20),

    UNIQUE KEY uq_bins_bin_cluster (bin_id, cluster_id),

    CONSTRAINT fk_bins_cluster
        FOREIGN KEY (cluster_id)
        REFERENCES bin_clusters(cluster_id)
);


-- ============================================================
-- 5. CREATE SENSOR READINGS TABLE
-- Stores (one row per reading, from ThingSpeak):
--   - cluster_id + bin_id   (ThingSpeak field5 + field4)
--   - ultrasonic fill level (field1)
--   - smoke detected 0/1    (field2)
--   - IMU tilt angle        (field3)
-- The (bin_id, cluster_id) pair must exist in bins, so a reading can never
-- carry a cluster that its bin does not belong to.
-- ============================================================

CREATE TABLE sensor_readings (
    id INT AUTO_INCREMENT PRIMARY KEY,
    cluster_id VARCHAR(50) NOT NULL,
    bin_id VARCHAR(50) NOT NULL,
    fill_level_percentage DECIMAL(5,2),
    smoke_detected TINYINT(1),
    tilt_angle DECIMAL(5,2),
    timestamp DATETIME NOT NULL,

    INDEX idx_sensor_readings_bin_time (bin_id, timestamp),

    CONSTRAINT fk_sensor_readings_bin_cluster
        FOREIGN KEY (bin_id, cluster_id)
        REFERENCES bins(bin_id, cluster_id)
);


-- ============================================================
-- 6. CREATE CAMERAS TABLE
-- One camera is associated with one bin cluster.
-- ============================================================

CREATE TABLE cameras (
    camera_id VARCHAR(50) PRIMARY KEY,
    cluster_id VARCHAR(50) NOT NULL,

    CONSTRAINT fk_cameras_cluster
        FOREIGN KEY (cluster_id)
        REFERENCES bin_clusters(cluster_id)
);


-- ============================================================
-- 7. CREATE DETECTION EVENTS TABLE
-- Events generated from:
-- Camera -> RTSP -> OpenCV -> YOLO -> ThingSpeak camera channel -> backend -> MySQL
--   field1 = event code, field2 = confidence, field3 = camera (1 = CAM_001),
--   field4 = cluster (checked against the camera), field5 = objects detected,
--   status = snapshot file name, entry_id = thingspeak_entry_id.
-- The event's cluster and bins come from cameras -> bin_clusters / bins.
-- ============================================================

CREATE TABLE detection_events (
    event_id INT AUTO_INCREMENT PRIMARY KEY,
    camera_id VARCHAR(50) NOT NULL,
    event_type VARCHAR(50) NOT NULL,
    confidence DECIMAL(4,2),
    timestamp DATETIME NOT NULL,
    snapshot VARCHAR(255),
    -- Each sync re-reads the same feed entries; UNIQUE stops duplicates.
    thingspeak_entry_id INT NULL UNIQUE,
    objects_detected INT NULL,

    -- The Cameras page lists one camera's events, newest first.
    INDEX idx_det_camera_time (camera_id, timestamp),

    CONSTRAINT fk_detection_events_camera
        FOREIGN KEY (camera_id)
        REFERENCES cameras(camera_id)
);


-- ============================================================
-- 8. INSERT THE LIVE CLUSTER
-- One cluster and one bin, fed by the ThingSpeak sensor channel.
-- Add more clusters and bins here when more hardware channels exist.
-- ============================================================

INSERT INTO bin_clusters
(cluster_id, location_name, latitude, longitude, gsm_module_id)
VALUES
('CLUSTER_001', 'Amchit Municipality Center', 34.1395000, 35.6455000, 'GSM_001');


-- ============================================================
-- 9. INSERT THE LIVE BIN
-- Sensor readings are inserted by the backend from ThingSpeak.
-- ============================================================

INSERT INTO bins
(bin_id, cluster_id, status)
VALUES
('BIN_001', 'CLUSTER_001', 'NORMAL');


-- ============================================================
-- 10. INSERT THE CLUSTER CAMERA
-- ============================================================

INSERT INTO cameras
(camera_id, cluster_id)
VALUES
('CAM_001', 'CLUSTER_001');


-- ============================================================
-- 11. DETECTION EVENTS
-- No sample rows: the backend inserts events from the ThingSpeak camera
-- channel, and the Pi uploads each photo to POST /api/snapshots/:filename.
-- ============================================================


-- ============================================================
-- 12. EXAMPLE: HOW THE BACKEND INSERTS ONE THINGSPEAK READING
-- field5 = cluster, field4 = bin, field1 = fill, field2 = smoke 0/1, field3 = tilt
-- ============================================================

-- INSERT INTO sensor_readings
-- (cluster_id, bin_id, fill_level_percentage, smoke_detected, tilt_angle, timestamp)
-- VALUES ('CLUSTER_001', 'BIN_001', 62.00, 0, 3.00, '2026-12-04 10:43:20');


-- ============================================================
-- 14. BASIC VERIFICATION QUERIES
-- ============================================================

SELECT * FROM bin_clusters;
SELECT * FROM bins;
SELECT id, cluster_id, bin_id, fill_level_percentage, smoke_detected,
       tilt_angle, timestamp
FROM sensor_readings
ORDER BY timestamp DESC;
SELECT * FROM cameras;
SELECT * FROM detection_events;


-- ============================================================
-- 15. QUERY: BINS WITH THEIR CLUSTER LOCATIONS
-- Useful basis for GET /api/bins
-- ============================================================

SELECT
    b.bin_id,
    b.status,
    bc.cluster_id,
    bc.location_name,
    bc.latitude,
    bc.longitude
FROM bins b
JOIN bin_clusters bc
    ON b.cluster_id = bc.cluster_id
ORDER BY b.bin_id;


-- ============================================================
-- 16. QUERY: EACH BIN WITH ITS LATEST SENSOR READING
-- Useful basis for the dashboard and GET /api/bins
-- ============================================================

SELECT
    b.bin_id,
    b.status,
    bc.cluster_id,
    bc.location_name,
    bc.latitude,
    bc.longitude,
    sr.fill_level_percentage,
    sr.smoke_detected,
    sr.tilt_angle,
    sr.timestamp
FROM bins b
JOIN bin_clusters bc
    ON b.cluster_id = bc.cluster_id
LEFT JOIN sensor_readings sr
    ON sr.id = (
        SELECT sr2.id
        FROM sensor_readings sr2
        WHERE sr2.bin_id = b.bin_id
        ORDER BY sr2.timestamp DESC, sr2.id DESC
        LIMIT 1
    )
ORDER BY b.bin_id;


-- ============================================================
-- 17. QUERY: DETECTION EVENTS WITH CAMERA + CLUSTER LOCATION
-- Useful basis for GET /api/detection-events
-- ============================================================

SELECT
    de.event_id,
    de.event_type,
    de.confidence,
    de.timestamp,
    de.snapshot,
    de.objects_detected,
    c.camera_id,
    bc.cluster_id,
    bc.location_name,
    bc.latitude,
    bc.longitude
FROM detection_events de
JOIN cameras c
    ON de.camera_id = c.camera_id
JOIN bin_clusters bc
    ON c.cluster_id = bc.cluster_id
ORDER BY de.timestamp DESC;


-- ============================================================
-- END OF FILE
-- ============================================================
