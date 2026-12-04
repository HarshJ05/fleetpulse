-- PostgreSQL: the "source of truth" for things people create and edit.

CREATE TABLE IF NOT EXISTS vehicles (
    veh_id        INTEGER PRIMARY KEY,
    name          TEXT NOT NULL,
    powertrain    TEXT NOT NULL,
    vehicle_class TEXT,
    engine        TEXT,
    transmission  TEXT,
    drive_wheels  TEXT,
    weight_lb     INTEGER
);

CREATE TABLE IF NOT EXISTS alert_rules (
    key        TEXT PRIMARY KEY,
    label      TEXT NOT NULL,
    threshold  REAL NOT NULL,
    unit       TEXT NOT NULL,
    enabled    BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO alert_rules (key, label, threshold, unit) VALUES
    ('speeding',      'Speeding',      120, 'km/h'),
    ('idling',        'Long idling',   600, 'seconds idle per trip'),
    ('harsh_braking', 'Harsh braking', 3,   'hard stops per trip')
ON CONFLICT (key) DO NOTHING;

CREATE TABLE IF NOT EXISTS alert_acks (
    veh_id   INTEGER NOT NULL REFERENCES vehicles(veh_id),
    trip     BIGINT  NOT NULL,
    rule_key TEXT    NOT NULL REFERENCES alert_rules(key),
    note     TEXT,
    acked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (veh_id, trip, rule_key)
);
