// The live map replays a 60-minute loop of real recorded trips.
// Every client that asks "where are the cars now?" gets the same answer,
// because the position in the loop is worked out from the clock.
// That is why the live view works on serverless hosting without a background process.

export const LOOP_MS = 60 * 60 * 1000;

export function loopPosition(nowMs = Date.now()) {
  return nowMs % LOOP_MS;
}

// A vehicle is "driving" if its newest reading is recent and it is moving,
// "idling" if the engine runs but it is standing still, otherwise "parked".
export function vehicleStatus({ ageMs, speed_kmh, rpm }) {
  if (ageMs > 5_000) return 'parked';
  if (speed_kmh >= 1) return 'driving';
  return rpm > 0 ? 'idling' : 'parked';
}
