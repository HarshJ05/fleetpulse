"""
Prepare the Vehicle Energy Dataset (VED) for FleetPulse.

Input : weekly CSV files from https://github.com/gsoh/VED (real OBD-II logs
        from cars driven in Ann Arbor, Michigan, Nov 2017 - Nov 2018)
Output: data/readings_*.parquet   -> every sensor reading (goes into ClickHouse)
        data/live_replay.parquet  -> a 60-minute loop of real trips used for the live map
        data/vehicles.csv         -> one row per vehicle (goes into PostgreSQL)

Run:  python data-prep/prepare.py <folder with VED csv files> <folder with VED xlsx files>
"""
import glob
import os
import sys

import numpy as np
import pandas as pd

RAW_DIR = sys.argv[1] if len(sys.argv) > 1 else "raw"
STATIC_DIR = sys.argv[2] if len(sys.argv) > 2 else "VED/Data"
OUT_DIR = os.path.join(os.path.dirname(__file__), "..", "data")

DAY1 = pd.Timestamp("2017-11-01").value // 1_000_000  # DayNum 1 = 1 Nov 2017, in epoch ms
END_MS = pd.Timestamp("2017-12-27").value // 1_000_000
MAX_GAP_S = 5            # gaps longer than this are treated as "no data", not as driving
LOOP_MS = 60 * 60 * 1000  # the live map replays a 60-minute loop
LIVE_VEHICLES = 60
PARK_GAP_MS = 45_000     # a vehicle waits 45 s between two trips in the loop

COLS = ["day", "veh_id", "trip", "ms", "lat", "lon", "speed_kmh", "maf", "rpm",
        "load", "oat", "fuel_rate", "ac_kw", "ac_w", "heat_w", "hv_a", "soc",
        "hv_v", "t1", "t2", "t3", "t4"]


def clean_week(path, vehicle_types):
    df = pd.read_csv(path, header=0, names=COLS, low_memory=False)
    df = df.dropna(subset=["lat", "lon", "speed_kmh"])

    # Absolute time: trip start day + milliseconds since the trip started
    df["ts"] = DAY1 + ((df["day"] - 1) * 86_400_000).round().astype("int64") + df["ms"].astype("int64")
    df = df[df["ts"] < END_MS]  # the last weekly file stops 30 minutes into 27 Dec; keep whole days only
    df = df.sort_values(["veh_id", "trip", "ts"]).reset_index(drop=True)

    same_trip = (df["veh_id"] == df["veh_id"].shift()) & (df["trip"] == df["trip"].shift())

    # Seconds since the previous reading of the same trip (0 for the first reading or after a gap)
    dt = (df["ts"] - df["ts"].shift()) / 1000
    df["dt_s"] = np.where(same_trip & (dt <= MAX_GAP_S), dt, 0.0)

    # Distance travelled since the previous reading, from the vehicle's own speed sensor
    # (GPS positions in the logs repeat for a few readings and then jump, so speed x time is more reliable)
    df["dist_m"] = df["speed_kmh"] / 3.6 * df["dt_s"]

    # Acceleration in km/h per second (negative = braking), measured over about one
    # second so the 0.2 s readings with whole-number speeds don't create fake spikes
    trip_no = (~same_trip).cumsum().to_numpy()
    key = trip_no * 10**13 + df["ts"].to_numpy()
    j = np.searchsorted(key, key - 1000, side="right") - 1      # last reading >= 1 s earlier
    j = np.clip(j, 0, len(df) - 1)
    elapsed = (df["ts"].to_numpy() - df["ts"].to_numpy()[j]) / 1000
    valid = (trip_no[j] == trip_no) & (elapsed >= 0.8) & (elapsed <= 3)
    dv = df["speed_kmh"].to_numpy() - df["speed_kmh"].to_numpy()[j]
    df["accel"] = np.where(valid, dv / np.where(valid, elapsed, 1), 0.0)

    # A harsh-braking event starts when deceleration first passes 15 km/h per second (about 0.42 g)
    hard = df["accel"] <= -15
    df["harsh_brake"] = (hard & ~(hard.shift(fill_value=False) & same_trip)).astype("uint8")

    # Fuel use in litres per hour: use the logged value, otherwise estimate it from
    # the mass air flow sensor (petrol: 14.7 g air per g fuel, 745 g per litre)
    est = df["maf"] * 3600 / (14.7 * 745)
    df["fuel_lph"] = df["fuel_rate"].fillna(est).fillna(0.0)
    df.loc[df["veh_id"].map(vehicle_types) == "EV", "fuel_lph"] = 0.0

    # Keep trips with at least one minute of data
    sizes = df.groupby(["veh_id", "trip"])["ts"].transform("size")
    df = df[sizes >= 60]

    out = pd.DataFrame({
        "veh_id": df["veh_id"].astype("uint16"),
        "trip": df["trip"].astype("uint32"),
        "ts": pd.to_datetime(df["ts"], unit="ms"),
        "lat": df["lat"].astype("float64"),
        "lon": df["lon"].astype("float64"),
        "speed_kmh": df["speed_kmh"].astype("float32"),
        "rpm": df["rpm"].fillna(0).astype("float32"),
        "fuel_lph": df["fuel_lph"].clip(0, 40).astype("float32"),
        "soc": df["soc"].astype("float32"),
        "oat_c": df["oat"].astype("float32"),
        "dt_s": df["dt_s"].astype("float32"),
        "dist_m": df["dist_m"].astype("float32"),
        "accel": df["accel"].clip(-60, 60).astype("float32"),
        "harsh_brake": df["harsh_brake"],
    })
    return out


def build_live_loop(readings):
    """Chain each vehicle's real trips back to back so a 60-minute loop always has cars moving."""
    drive_time = readings.groupby("veh_id")["dt_s"].sum().sort_values(ascending=False)
    chosen = drive_time.index[:LIVE_VEHICLES]
    rng = np.random.default_rng(7)
    rows = []
    for veh in chosen:
        v = readings[readings["veh_id"] == veh]
        cursor = int(rng.integers(0, 15_000))  # stagger start times slightly
        for trip, t in v.groupby("trip", sort=False):
            if cursor >= LOOP_MS:
                break
            start = t["ts"].iloc[0]
            offset = ((t["ts"] - start).dt.total_seconds() * 1000).astype("int64") + cursor
            t = t.assign(loop_ms=offset)
            t = t[t["loop_ms"] < LOOP_MS]
            rows.append(t)
            cursor = int(t["loop_ms"].iloc[-1]) + PARK_GAP_MS if len(t) else LOOP_MS
    live = pd.concat(rows)
    return pd.DataFrame({
        "loop_ms": live["loop_ms"].astype("uint32"),
        "veh_id": live["veh_id"],
        "trip": live["trip"],
        "lat": live["lat"],
        "lon": live["lon"],
        "speed_kmh": live["speed_kmh"],
        "rpm": live["rpm"],
        "fuel_lph": live["fuel_lph"],
        "soc": live["soc"],
    }).sort_values(["loop_ms", "veh_id"])


def load_vehicles():
    a = pd.read_excel(os.path.join(STATIC_DIR, "VED_Static_Data_ICE&HEV.xlsx"))
    b = pd.read_excel(os.path.join(STATIC_DIR, "VED_Static_Data_PHEV&EV.xlsx"))
    b = b.rename(columns={"EngineType": "Vehicle Type"})
    v = pd.concat([a, b], ignore_index=True)
    v = v.rename(columns={
        "VehId": "veh_id", "Vehicle Type": "powertrain", "Vehicle Class": "vehicle_class",
        "Engine Configuration & Displacement": "engine", "Transmission": "transmission",
        "Drive Wheels": "drive_wheels", "Generalized_Weight": "weight_lb",
    })
    v = v.replace({"NO DATA": None})
    v["name"] = v["veh_id"].map(lambda i: f"Unit {i:03d}")
    return v[["veh_id", "name", "powertrain", "vehicle_class", "engine", "transmission",
              "drive_wheels", "weight_lb"]].sort_values("veh_id")


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    vehicles = load_vehicles()
    types = dict(zip(vehicles["veh_id"], vehicles["powertrain"]))

    weeks = sorted(glob.glob(os.path.join(RAW_DIR, "VED_*_week.csv")))
    all_weeks, total = [], 0
    for i, path in enumerate(weeks, 1):
        week = clean_week(path, types)
        week.to_parquet(os.path.join(OUT_DIR, f"readings_{i:02d}.parquet"),
                        index=False, compression="zstd")
        total += len(week)
        print(f"{os.path.basename(path)}: {len(week):,} readings")
        if i <= 2:
            all_weeks.append(week)

    live = build_live_loop(pd.concat(all_weeks))
    live.to_parquet(os.path.join(OUT_DIR, "live_replay.parquet"), index=False, compression="zstd")

    seen = set()
    for p in glob.glob(os.path.join(OUT_DIR, "readings_*.parquet")):
        seen |= set(pd.read_parquet(p, columns=["veh_id"])["veh_id"].unique().tolist())
    vehicles = vehicles[vehicles["veh_id"].isin(seen)]
    vehicles.to_csv(os.path.join(OUT_DIR, "vehicles.csv"), index=False)

    print(f"total readings: {total:,}")
    print(f"vehicles: {len(vehicles)}  live loop rows: {len(live):,}  live vehicles: {live['veh_id'].nunique()}")


if __name__ == "__main__":
    main()
