-- MySQL dump 10.13  Distrib 8.0.40, for Win64 (x86_64)
--
-- Host: localhost    Database: binsightdb
-- ------------------------------------------------------
-- Server version	8.0.40

/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!50503 SET NAMES utf8mb4 */;
/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;
/*!40103 SET TIME_ZONE='+00:00' */;
/*!40014 SET @OLD_UNIQUE_CHECKS=@@UNIQUE_CHECKS, UNIQUE_CHECKS=0 */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;
/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;

--
-- Table structure for table `bin_clusters`
--

DROP TABLE IF EXISTS `bin_clusters`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `bin_clusters` (
  `cluster_id` varchar(50) NOT NULL,
  `location_name` varchar(100) DEFAULT NULL,
  `latitude` decimal(10,7) DEFAULT NULL,
  `longitude` decimal(10,7) DEFAULT NULL,
  `gsm_module_id` varchar(50) DEFAULT NULL,
  PRIMARY KEY (`cluster_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `bin_clusters`
--

LOCK TABLES `bin_clusters` WRITE;
/*!40000 ALTER TABLE `bin_clusters` DISABLE KEYS */;
INSERT INTO `bin_clusters` VALUES ('CLUSTER_001','Amchit Municipality Center',34.1395000,35.6455000,'GSM_001');
/*!40000 ALTER TABLE `bin_clusters` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `bins`
--

DROP TABLE IF EXISTS `bins`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `bins` (
  `bin_id` varchar(50) NOT NULL,
  `cluster_id` varchar(50) NOT NULL,
  `status` varchar(20) DEFAULT NULL,
  PRIMARY KEY (`bin_id`),
  KEY `cluster_id` (`cluster_id`),
  CONSTRAINT `bins_ibfk_1` FOREIGN KEY (`cluster_id`) REFERENCES `bin_clusters` (`cluster_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `bins`
--

LOCK TABLES `bins` WRITE;
/*!40000 ALTER TABLE `bins` DISABLE KEYS */;
INSERT INTO `bins` VALUES ('BIN_001','CLUSTER_001','FULL');
/*!40000 ALTER TABLE `bins` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `cameras`
--

DROP TABLE IF EXISTS `cameras`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `cameras` (
  `camera_id` varchar(50) NOT NULL,
  `cluster_id` varchar(50) NOT NULL,
  PRIMARY KEY (`camera_id`),
  KEY `cluster_id` (`cluster_id`),
  CONSTRAINT `cameras_ibfk_1` FOREIGN KEY (`cluster_id`) REFERENCES `bin_clusters` (`cluster_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `cameras`
--

LOCK TABLES `cameras` WRITE;
/*!40000 ALTER TABLE `cameras` DISABLE KEYS */;
INSERT INTO `cameras` VALUES ('CAM_001','CLUSTER_001');
/*!40000 ALTER TABLE `cameras` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `detection_events`
--

DROP TABLE IF EXISTS `detection_events`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `detection_events` (
  `event_id` int NOT NULL AUTO_INCREMENT,
  `camera_id` varchar(50) NOT NULL,
  `event_type` varchar(50) NOT NULL,
  `confidence` decimal(4,2) DEFAULT NULL,
  `timestamp` datetime NOT NULL,
  `snapshot` varchar(255) DEFAULT NULL,
  PRIMARY KEY (`event_id`),
  KEY `camera_id` (`camera_id`),
  CONSTRAINT `detection_events_ibfk_1` FOREIGN KEY (`camera_id`) REFERENCES `cameras` (`camera_id`)
) ENGINE=InnoDB AUTO_INCREMENT=13 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `detection_events`
--

LOCK TABLES `detection_events` WRITE;
/*!40000 ALTER TABLE `detection_events` DISABLE KEYS */;
INSERT INTO `detection_events` VALUES (7,'CAM_001','GARBAGE_OUTSIDE_BIN',0.91,'2026-09-23 08:15:00','CAM_001_2026-09-23_08-15-00.jpg'),(11,'CAM_001','GARBAGE_TRUCK_STOP',0.93,'2026-09-23 10:05:00','CAM_001_2026-09-23_10-05-00.jpg');
/*!40000 ALTER TABLE `detection_events` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `sensor_readings`
--

DROP TABLE IF EXISTS `sensor_readings`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `sensor_readings` (
  `id` int NOT NULL AUTO_INCREMENT,
  `bin_id` varchar(50) NOT NULL,
  `cluster_id` varchar(50) NOT NULL,
  `fill_level_percentage` decimal(5,2) DEFAULT NULL,
  `smoke_detected` tinyint(1) DEFAULT NULL,
  `tilt_angle` decimal(5,2) DEFAULT NULL,
  `timestamp` datetime NOT NULL,
  PRIMARY KEY (`id`),
  KEY `bin_id` (`bin_id`),
  CONSTRAINT `sensor_readings_ibfk_1` FOREIGN KEY (`bin_id`) REFERENCES `bins` (`bin_id`)
) ENGINE=InnoDB AUTO_INCREMENT=57 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `sensor_readings`
--

LOCK TABLES `sensor_readings` WRITE;
/*!40000 ALTER TABLE `sensor_readings` DISABLE KEYS */;
INSERT INTO `sensor_readings` VALUES (35,'BIN_001',72.50,115.20,3.40,'2026-11-09 12:53:42'),(36,'BIN_001',72.50,115.20,3.40,'2026-11-09 12:59:48'),(37,'BIN_001',62.50,135.20,4.40,'2026-11-09 13:00:18'),(38,'BIN_001',0.00,0.00,0.00,'2026-11-10 21:05:05'),(39,'BIN_001',100.00,100.00,100.00,'2026-11-10 21:05:47'),(40,'BIN_001',65.00,99.00,44.00,'2026-11-10 21:13:14'),(41,'BIN_001',10.00,20.00,30.00,'2026-11-18 13:38:34'),(42,'BIN_001',10.00,200.00,30.00,'2026-11-18 13:39:11'),(43,'BIN_001',10.00,200.00,30.00,'2026-11-18 13:39:51'),(44,'BIN_001',10.00,200.00,30.00,'2026-11-18 13:40:34'),(45,'BIN_001',10.00,20.00,300.00,'2026-11-18 14:01:47'),(46,'BIN_001',10.00,46.00,300.00,'2026-11-18 14:03:16'),(47,'BIN_001',100.00,10.50,43.77,'2026-11-18 14:07:22'),(48,'BIN_001',100.00,10.50,43.77,'2026-11-18 14:08:31'),(49,'BIN_001',100.00,10.50,43.77,'2026-11-18 14:08:46'),(50,'BIN_001',70.00,115.00,47.00,'2026-11-18 15:58:19'),(51,'BIN_001',44.00,115.00,40.00,'2026-11-18 16:13:57'),(52,'BIN_001',62.00,0.00,3.00,'2026-12-03 22:57:12'),(53,'BIN_001',62.00,0.00,0.00,'2026-12-03 22:58:04'),(54,'BIN_001',62.00,0.00,0.00,'2026-12-03 22:59:04'),(55,'BIN_001',100.00,1.00,30.00,'2026-12-04 10:14:39'),(56,'BIN_001',100.00,1.00,30.00,'2026-12-04 10:43:20');
/*!40000 ALTER TABLE `sensor_readings` ENABLE KEYS */;
UNLOCK TABLES;
/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;

/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;
/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40014 SET UNIQUE_CHECKS=@OLD_UNIQUE_CHECKS */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;

-- Dump completed on 2026-12-04 10:51:26
