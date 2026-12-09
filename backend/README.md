# BinSight Backend

Node.js, TypeScript, Express, and MySQL API for the supplied `binsightdb` schema.

## Setup

1. Ensure a working MySQL server is running and `binsightdb` is available.
2. Create `.env` from `.env.example` and enter your database connection settings.
   An explicitly empty `DB_PASSWORD` is accepted for local accounts that use no password.
   Set `INGEST_API_KEY` to a random value of at least 32 characters before using
   either POST route from a sensor gateway or AI service. Do not put it in Angular.
3. Run `npm.cmd install` on Windows (or `npm install` on other platforms).
4. Run `npm.cmd run build`.
5. Run `npm.cmd run check:backend` to verify the database and read endpoints.
   Run `npm.cmd run check:ingestion` to test writes (it removes its own test rows).
   Run `npm.cmd run demo:reading` to leave one 96% fill reading for the first bin
   in MySQL, then refresh the dashboard. This demo row is not removed.
6. Run `npm.cmd run dev` for development, or `npm.cmd start` after building.

The default URL is `http://localhost:3000`. Startup verifies the database connection
before accepting HTTP requests. The server binds to `127.0.0.1` by default;
set `HOST` only behind an authenticated HTTPS reverse proxy. `.env` is ignored by Git.

## Read Endpoints

- `GET /api/health`: returns `{ "status": "ok" }`.
- `GET /api/bins`: returns all bins with cluster locations, the latest sensor
  readings, stored status, and computed fill status. Properties use camelCase.
  `readingStale` is true when a reading is older than 24 hours by default or
  more than 5 minutes in the future. Stale readings keep their measurements
  and fill status. `readingStale` marks the sample as old.
  Configure the threshold with `DATA_STALE_AFTER_MINUTES`.
  Missing readings return null values. Timestamps are serialized as ISO strings
  using the database driver's local timezone interpretation of MySQL DATETIME.
- `GET /api/bins/:id`: returns one bin with the same fields; unknown IDs return 404.
- `GET /api/bins/:id/readings`: returns its readings oldest first; unknown bins return 404.
- `GET /api/sensor-readings`: returns newest readings first. Optional `bin_id`,
  `from`, and `to` query parameters filter the result. Dates use ISO format;
  invalid filters return 400.
- `GET /api/cameras`: returns `[{ camera_id, cluster_id, location, status,
  last_event_time, last_event_type, event_count }]`. The Pi sends events, not
  heartbeats, so `status` is `ACTIVE` (an event in the last 24 hours), `IDLE`
  (an older event) or `NO_EVENTS`.
- `GET /api/cameras/:id/events?limit=20&before=<event_id>&type=<event_type>`:
  that camera's events, newest first: `[{ event_id, event_type, confidence,
  objects_detected, timestamp, snapshot_url }]`. `limit` is 1-100 (default 20).
  `before` continues after that event (for "Load more"). `type` is optional.
  `snapshot_url` is `/snapshots/<snapshot>`, or null when there is no snapshot.
  Unknown cameras return 404; invalid parameters return 400.
- `GET /api/detection-events/:id`: returns one event (the `Location` of a POST);
  invalid IDs return 400 and unknown IDs return 404.
- `GET /api/dashboard/summary`: returns computed bin status counts, total event
  count, total camera count, and the newest reading/event timestamp.
  `activeAiEvents` and `onlineCameras` are null because the schema does not
  record active event or camera online state. `totalAiEvents` counts all events.
  `staleBins` counts bins with outdated readings.

Fill status thresholds: below 70 is NORMAL (below capacity), below 85 is
WARNING, below 95 is NEEDS_COLLECTION, and 95 or above is CRITICAL. The dashboard
treats 70 or above as full. A tilt of 45 degrees or more is stored as FALLEN.
`FULL_FILL_PERCENTAGE` and `FALLEN_TILT_DEGREES` change those cutoffs.

`check:backend` uses the actual configured database, checks that all five tables
are queryable, compares the read endpoints with database counts and latest sensor
readings, and closes its temporary HTTP server and database connections afterward.

## Write Endpoints

All POST routes require `Authorization: Bearer <INGEST_API_KEY>` and accept JSON.
The sensor and camera routes use the report's snake_case field names. If the key
is unset, writes return 503.
Invalid credentials return 401. The routes return
the created record with HTTP 201. Unknown bin/camera IDs return 404; malformed
values return 400. Timestamps accept `YYYY-MM-DD HH:mm:ss` in the server's local
timezone or a timezone-qualified ISO datetime such as `2026-05-03T10:30:00Z`.

- `POST /api/sensor-readings`: `bin_id`, `timestamp`, `fill_level_percentage`
  (0-100), `gas_level` (0-9999.99), and `tilt_angle` (-999.99 to 999.99)
  are all required. Complete readings prevent a partial update from hiding
  a previously known fill level or gas measurement.
- `POST /api/detection-events`: `camera_id`, `event_type`, and `timestamp` are
  required. Event types are `GARBAGE_OUTSIDE_BIN`, `GARBAGE_TRUCK_PASS`, and
  `GARBAGE_TRUCK_STOP`. `confidence` (0-1) and `snapshot` (a filename, not an
  image URL) are optional. The response includes a `Location` header.

The sensor route ingests already-decoded sensor data. YOLO inference and image
upload/storage are separate integrations.
The ingestion key protects machine-to-machine writes only. The read-only
dashboard has no user authentication yet; add that and HTTPS before deployment.

## Event photos (Pi → backend)

The Pi uploads each event's photo separately from the ThingSpeak entry:

    POST /api/snapshots/<filename>
    Content-Type: image/jpeg
    X-API-Key: <SNAPSHOT_KEY>
    <raw JPEG bytes, not multipart or JSON>

- A wrong or missing key returns 401 (503 if `SNAPSHOT_KEY` is not set, or is under 32 characters).
- The file name must match `CAM_001_2026-12-09_12-00-00_GARBAGE_OUTSIDE_BIN.jpg`
  (`^CAM_\d{3}_\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}_[A-Z_]+\.jpg$`), otherwise 400.
- Over 5 MB returns 413; another content type returns 415; a body that is not a JPEG returns 400.
- The photo is saved as `uploads/snapshots/<filename>` (or `SNAPSHOT_DIR`), replacing
  any earlier upload, because the Pi may retry. Success returns 201.
- `GET /snapshots/<filename>` serves the saved photos.

The photo can arrive a few seconds before or after the event is synced from ThingSpeak.
Events never wait for their photo; the dashboard shows "No photo yet" and picks the
photo up on a later refresh.

Test:

    curl -X POST -H "Content-Type: image/jpeg" -H "X-API-Key: <key>" --data-binary @test.jpg http://<backend>:3000/api/snapshots/CAM_001_2026-12-09_12-00-00_GARBAGE_OUTSIDE_BIN.jpg

The Pi must reach the backend over the network, so set `HOST=0.0.0.0` and allow the
port through the firewall. That also exposes the read-only API, which has no user
login yet: keep it to the local network.

## ThingSpeak sensor feed

The hardware team posts fill, gas, and tilt to a ThingSpeak channel. The backend
polls that channel and stores complete samples on `THINGSPEAK_BIN_ID` (default
`BIN_001`). Set `THINGSPEAK_CHANNEL_ID`, `THINGSPEAK_READ_API_KEY`, and optionally
`THINGSPEAK_POLL_SECONDS` (at least 15). Field 1 is fill percentage, field 2 is
gas, and field 3 is tilt. A missing field keeps its last stored value. An update with no fields is ignored. Each new sample
updates `bins.status` to `FALLEN` when tilt reaches the fallen threshold, otherwise
`FULL` at or above the fill threshold, otherwise `NORMAL`.

The channel write key stays with the hardware team. Do not put it in `.env` or Angular.

## ThingSpeak camera feed

The Pi posts YOLO detections to a separate ThingSpeak channel. Set
`THINGSPEAK_CAMERA_CHANNEL_ID` and `THINGSPEAK_CAMERA_READ_API_KEY` to poll it on the
same `THINGSPEAK_POLL_SECONDS` interval. Each entry becomes one `detection_events` row:

| ThingSpeak       | Column                | Rule |
|------------------|-----------------------|------|
| field1           | `event_type`          | 1 `GARBAGE_OUTSIDE_BIN`, 2 `GARBAGE_TRUCK_PASS`, 3 `GARBAGE_TRUCK_STOP`; any other code is skipped |
| field2           | `confidence`          | 0 to 1; anything else is stored as null |
| field3           | `camera_id`           | `CAM_` + 3-digit number (1 is `CAM_001`); an unknown camera is skipped |
| field4           | (none)                | `CLUSTER_` + 3-digit number; a mismatch with the camera's cluster is logged as a warning, and the event is still stored |
| field5           | `objects_detected`    | whole number, else null |
| status           | `snapshot`            | file name only: a URL or path is cut to its file name; invalid names become null (fetched with `status=true`) |
| created_at (UTC) | `timestamp`           | stored in server local time, like sensor readings |
| entry_id         | `thingspeak_entry_id` | `UNIQUE`; `INSERT IGNORE` skips entries already stored |

The event's cluster and bins come from `cameras` → `bin_clusters` / `bins`, so
`detection_events` has no cluster column. For an existing database, run `../database/migrate_detection_events.sql`
once to add the two columns. Run `npm.cmd run test:camera` for the mapping tests.

The schema source is `../database/binsight_db.sql`. Its initialization script
drops existing tables: do not rerun it against an existing populated database
without first reviewing and backing up that data.
