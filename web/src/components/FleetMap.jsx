// Leaflet map with one square marker per vehicle. Markers glide between the
// 2-second position updates with a CSS transition (turned off while zooming).
import { useEffect, useMemo, useState } from 'react';
import L from 'leaflet';
import { MapContainer, Marker, TileLayer, Polyline, CircleMarker, Tooltip, useMap } from 'react-leaflet';

const ANN_ARBOR = [42.275, -83.735];
// Esri's light grey canvas: free, no API key, and quiet enough for coloured markers to stand out
const TILES = 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}';
const LABELS = 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}';
const ATTRIBUTION = 'Tiles &copy; Esri &mdash; Esri, HERE, Garmin, &copy; OpenStreetMap contributors';

const iconCache = new Map();
function vehicleIcon(state, selected) {
  const key = `${state}:${selected}`;
  if (!iconCache.has(key)) {
    iconCache.set(key, L.divIcon({
      className: 'veh-wrap',
      html: `<div class="veh-marker ${state}${selected ? ' selected' : ''}"></div>`,
      iconSize: [14, 14],
      iconAnchor: [7, 7],
    }));
  }
  return iconCache.get(key);
}

function ZoomGuard() {
  const map = useMap();
  useEffect(() => {
    const el = map.getContainer();
    const on = () => el.classList.add('zooming');
    const off = () => el.classList.remove('zooming');
    map.on('zoomstart', on);
    map.on('zoomend', off);
    return () => { map.off('zoomstart', on); map.off('zoomend', off); };
  }, [map]);
  return null;
}

function FlyTo({ target }) {
  const map = useMap();
  useEffect(() => {
    if (target) map.flyTo(target, Math.max(map.getZoom(), 14), { duration: 0.6 });
  }, [map, target?.[0], target?.[1]]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

function FitBounds({ points }) {
  const map = useMap();
  useEffect(() => {
    if (points?.length) map.fitBounds(L.latLngBounds(points), { padding: [30, 30] });
  }, [map, points]);
  return null;
}

// Fit the map to the fleet once, when the first positions arrive (not on every update)
// Leaflet measures its box once; when the box changes size (menu slimmed, window resized) it must re-measure
function KeepSized() {
  const map = useMap();
  useEffect(() => {
    const ro = new ResizeObserver(() => map.invalidateSize({ animate: false }));
    ro.observe(map.getContainer());
    return () => ro.disconnect();
  }, [map]);
  return null;
}

function FitFleetOnce({ vehicles }) {
  const map = useMap();
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (done || vehicles.length === 0) return;
    // Fit to where most of the fleet is (5th–95th percentile), so one far-away car doesn't zoom everything out
    const pick = (xs, q) => xs[Math.min(xs.length - 1, Math.max(0, Math.round(q * (xs.length - 1))))];
    const lats = vehicles.map((v) => v.lat).sort((a, b) => a - b);
    const lons = vehicles.map((v) => v.lon).sort((a, b) => a - b);
    map.fitBounds([[pick(lats, 0.05), pick(lons, 0.05)], [pick(lats, 0.95), pick(lons, 0.95)]], { padding: [24, 24], maxZoom: 14 });
    setDone(true);
  }, [map, vehicles, done]);
  return null;
}

export function LiveMap({ vehicles, selectedId, onSelect, flyTarget }) {
  return (
    <MapContainer center={ANN_ARBOR} zoom={12} className="map" preferCanvas={false} aria-label="Live map of vehicles">
      <KeepSized />
      <TileLayer url={TILES} attribution={ATTRIBUTION} maxZoom={16} />
      <TileLayer url={LABELS} maxZoom={16} />
      <ZoomGuard />
      <FitFleetOnce vehicles={vehicles} />
      <FlyTo target={flyTarget} />
      {vehicles.map((v) => (
        <Marker
          key={v.veh_id}
          position={[v.lat, v.lon]}
          icon={vehicleIcon(v.rule_state ? `alert ${v.rule_state}` : v.status, v.veh_id === selectedId)}
          eventHandlers={{ click: () => onSelect(v.veh_id) }}
          keyboard={false}
          title={v.name}
          zIndexOffset={v.veh_id === selectedId ? 1000 : 0}
        />
      ))}
    </MapContainer>
  );
}

export function TripMap({ points, cursor }) {
  const line = useMemo(() => points.map((p) => [p.lat, p.lon]), [points]);
  const brakes = useMemo(() => points.filter((p) => p.harsh_brake === 1), [points]);
  const current = points[cursor];
  return (
    <MapContainer center={line[0] || ANN_ARBOR} zoom={13} className="map" aria-label="Map of the trip route">
      <KeepSized />
      <TileLayer url={TILES} attribution={ATTRIBUTION} maxZoom={16} />
      <TileLayer url={LABELS} maxZoom={16} />
      <FitBounds points={line} />
      <div className="map-key" aria-hidden="true"><span><i className="k start" />Start</span><span><i className="k end" />End</span><span><i className="k now" />Now</span><span><i className="k brake" />Harsh brake</span></div>
      <Polyline positions={line} pathOptions={{ color: '#24557f', weight: 4, opacity: 0.85 }} />
      {brakes.map((p) => (
        <CircleMarker key={p.ts} center={[p.lat, p.lon]} radius={7} pathOptions={{ color: '#c62828', weight: 2, fillColor: '#fff', fillOpacity: 1 }}>
          <Tooltip>Harsh brake: {p.accel} km/h per second</Tooltip>
        </CircleMarker>
      ))}
      {line.length > 0 && <CircleMarker center={line[0]} radius={6} pathOptions={{ color: '#24557f', weight: 3, fillColor: '#fff', fillOpacity: 1 }}><Tooltip>Start</Tooltip></CircleMarker>}
      {line.length > 0 && <CircleMarker center={line[line.length - 1]} radius={6} pathOptions={{ color: '#fff', weight: 2, fillColor: '#24557f', fillOpacity: 1 }}><Tooltip>End</Tooltip></CircleMarker>}
      {current && (
        <CircleMarker center={[current.lat, current.lon]} radius={8} pathOptions={{ color: '#fff', weight: 3, fillColor: '#14202b', fillOpacity: 1 }}><Tooltip>Now</Tooltip></CircleMarker>
      )}
    </MapContainer>
  );
}
