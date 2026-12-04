-- ClickHouse: fast analytics over millions of time-stamped sensor readings.

-- 1. Every reading from every car (about 1 per second while driving)
CREATE TABLE IF NOT EXISTS readings (
    veh_id    UInt16,
    trip      UInt32,
    ts        DateTime64(3, 'UTC'),
    lat       Float64,
    lon       Float64,
    speed_kmh Float32,
    rpm       Float32,
    fuel_lph  Float32,
    soc       Nullable(Float32),
    oat_c     Nullable(Float32),
    dt_s      Float32,   -- seconds since the previous reading of the trip
    dist_m    Float32,   -- metres driven since the previous reading
    accel     Float32,   -- km/h per second, negative = braking
    harsh_brake UInt8    -- 1 where a harsh-braking event starts
) ENGINE = MergeTree
PARTITION BY toYYYYMM(ts)
ORDER BY (veh_id, trip, ts);

-- 2. One row per trip, kept up to date automatically by a materialized view
CREATE TABLE IF NOT EXISTS trip_summary (
    veh_id       UInt16,
    trip         UInt32,
    started_at   SimpleAggregateFunction(min, DateTime64(3, 'UTC')),
    ended_at     SimpleAggregateFunction(max, DateTime64(3, 'UTC')),
    samples      SimpleAggregateFunction(sum, UInt64),
    distance_m   SimpleAggregateFunction(sum, Float64),
    drive_s      SimpleAggregateFunction(sum, Float64),
    idle_s       SimpleAggregateFunction(sum, Float64),
    fuel_l       SimpleAggregateFunction(sum, Float64),
    max_speed    SimpleAggregateFunction(max, Float32),
    harsh_brakes SimpleAggregateFunction(sum, UInt64)
) ENGINE = AggregatingMergeTree
ORDER BY (veh_id, trip);

CREATE MATERIALIZED VIEW IF NOT EXISTS trip_summary_mv TO trip_summary AS
SELECT
    veh_id,
    trip,
    min(ts)                               AS started_at,
    max(ts)                               AS ended_at,
    count()                               AS samples,
    sum(dist_m)                           AS distance_m,
    sum(dt_s)                             AS drive_s,
    sumIf(dt_s, speed_kmh < 1 AND rpm > 0) AS idle_s,
    sum(fuel_lph * dt_s / 3600)           AS fuel_l,
    max(speed_kmh)                        AS max_speed,
    sum(harsh_brake)                      AS harsh_brakes
FROM readings
GROUP BY veh_id, trip;

-- 3. One row per vehicle per day, also kept up to date by a materialized view.
--    The dashboard reads this instead of scanning millions of raw readings.
CREATE TABLE IF NOT EXISTS fleet_daily (
    day          Date,
    veh_id       UInt16,
    samples      SimpleAggregateFunction(sum, UInt64),
    distance_m   SimpleAggregateFunction(sum, Float64),
    drive_s      SimpleAggregateFunction(sum, Float64),
    idle_s       SimpleAggregateFunction(sum, Float64),
    fuel_l       SimpleAggregateFunction(sum, Float64),
    max_speed    SimpleAggregateFunction(max, Float32),
    harsh_brakes SimpleAggregateFunction(sum, UInt64)
) ENGINE = AggregatingMergeTree
ORDER BY (day, veh_id);

CREATE MATERIALIZED VIEW IF NOT EXISTS fleet_daily_mv TO fleet_daily AS
SELECT
    toDate(ts)                            AS day,
    veh_id,
    count()                               AS samples,
    sum(dist_m)                           AS distance_m,
    sum(dt_s)                             AS drive_s,
    sumIf(dt_s, speed_kmh < 1 AND rpm > 0) AS idle_s,
    sum(fuel_lph * dt_s / 3600)           AS fuel_l,
    max(speed_kmh)                        AS max_speed,
    sum(harsh_brake)                      AS harsh_brakes
FROM readings
GROUP BY day, veh_id;

-- 4. A 60-minute loop of real trips that drives the live map
CREATE TABLE IF NOT EXISTS live_replay (
    loop_ms   UInt32,
    veh_id    UInt16,
    trip      UInt32,
    lat       Float64,
    lon       Float64,
    speed_kmh Float32,
    rpm       Float32,
    fuel_lph  Float32,
    soc       Nullable(Float32)
) ENGINE = MergeTree
ORDER BY (loop_ms, veh_id);

-- 5. A copy of the vehicle list, so the AI chat can join on it
CREATE TABLE IF NOT EXISTS vehicles (
    veh_id        UInt16,
    name          String,
    powertrain    String,
    vehicle_class String,
    engine        String,
    weight_lb     UInt16
) ENGINE = MergeTree
ORDER BY veh_id;
