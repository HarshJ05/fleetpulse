// Leaflet map with one square marker per vehicle. Markers glide between the
// 2-second position updates with a CSS transition (turned off while zooming).
import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { MapContainer, Marker, TileLayer, Polyline, CircleMarker, Tooltip, useMap } from 'react-leaflet';
import { Maximize } from 'lucide-react';
import { markerHtml, markerState } from './Markers.jsx';
import { useColors, useTheme } from '../theme.js';

const ANN_ARBOR = [42.275, -83.735];
// Esri's grey canvases (light and dark): free, no API key, and quiet enough for coloured markers to stand out
const esri = (name) => `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/${name}/MapServer/tile/{z}/{y}/{x}`;
const BASEMAP = {
  light: { tiles: esri('World_Light_Gray_Base'), labels: esri('World_Light_Gray_Reference') },
  dark: { tiles: esri('World_Dark_Gray_Base'), labels: esri('World_Dark_Gray_Reference') },
};
function Basemap() {
  const theme = useTheme();
  return (
    <>
      <TileLayer key={`t-${theme}`} url={BASEMAP[theme].tiles} attribution={ATTRIBUTION} maxZoom={16} />
      <TileLayer key={`l-${theme}`} url={BASEMAP[theme].labels} maxZoom={16} />
    </>
  );
}
const ATTRIBUTION = 'Tiles &copy; Esri &mdash; Esri, HERE, Garmin, &copy; OpenStreetMap contributors';

const iconCache = new Map();
function vehicleIcon(state, selected) {
  const key = `${state}:${selected}`;
  if (!iconCache.has(key)) {
    const size = selected ? 34 : 18;
    iconCache.set(key, L.divIcon({ className: 'veh-wrap', html: markerHtml(state, selected), iconSize: [size, size], iconAnchor: [size / 2, size / 2] }));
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
    if (!target) return;
    // The Live page is kept (hidden) while you're elsewhere; when it reappears Leaflet may still hold a
    // zero size, and flying with it produces NaN coordinates. Re-measure first, and skip if still hidden.
    map.invalidateSize({ animate: false });
    const { x, y } = map.getSize();
    if (!x || !y) return;
    map.flyTo(target, Math.max(map.getZoom(), 14), { duration: 0.6 });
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

// Fit to where most of the fleet is (5th–95th percentile), so one far-away car doesn't zoom everything out
function fitFleet(map, vehicles) {
  const pick = (xs, q) => xs[Math.min(xs.length - 1, Math.max(0, Math.round(q * (xs.length - 1))))];
  const lats = vehicles.map((v) => v.lat).sort((a, b) => a - b);
  const lons = vehicles.map((v) => v.lon).sort((a, b) => a - b);
  map.fitBounds([[pick(lats, 0.05), pick(lons, 0.05)], [pick(lats, 0.95), pick(lons, 0.95)]], { padding: [32, 32], maxZoom: 14 });
}

// Fit once, when the first positions arrive (not on every update)
function FitFleetOnce({ vehicles }) {
  const map = useMap();
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (done || vehicles.length === 0) return;
    fitFleet(map, vehicles);
    setDone(true);
  }, [map, vehicles, done]);
  return null;
}

// A map control under the zoom buttons that brings the whole fleet back into view
function FitFleetButton({ vehicles }) {
  const map = useMap();
  const ref = useRef(null);
  useEffect(() => { if (ref.current) L.DomEvent.disableClickPropagation(ref.current); }, []);
  return (
    <div className="leaflet-top leaflet-left fit-ctl" ref={ref}>
      <div className="leaflet-bar leaflet-control">
        <button type="button" className="fit-btn" onClick={() => fitFleet(map, vehicles)} aria-label="Show the whole fleet" title="Show the whole fleet">
          <Maximize size={15} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

// The callout beside the selected vehicle: an ordinary React element positioned over the map
// (not a Leaflet tooltip, which swallows clicks and loses its place when the map is hidden and shown).
// It follows the vehicle as it glides, and flips to the left near the right edge.
function CalloutOverlay({ lat, lon, children }) {
  const map = useMap();
  const ref = useRef(null);
  const [view, setView] = useState({ pt: null, glide: false });
  useEffect(() => {
    const place = (glide) => () => {
      const size = map.getSize();
      if (!size.x || !size.y) return; // hidden: nothing to place against
      setView({ pt: map.latLngToContainerPoint([lat, lon]), size, glide });
    };
    const now = place(false);
    place(true)();
    map.on('move zoom viewreset resize', now);
    return () => map.off('move zoom viewreset resize', now);
  }, [map, lat, lon]);
  // keep presses inside the callout from dragging or zooming the map (clicks still reach React)
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const stop = (e) => e.stopPropagation();
    const types = ['mousedown', 'pointerdown', 'touchstart', 'dblclick', 'wheel'];
    types.forEach((t) => el.addEventListener(t, stop));
    return () => types.forEach((t) => el.removeEventListener(t, stop));
  }, []);
  const { pt, size, glide } = view;
  const left = pt && size && pt.x + 290 > size.x;
  return (
    <div ref={ref} className={`map-callout${glide ? ' glide' : ''}${left ? ' left' : ''}`}
      style={pt ? { transform: `translate(${Math.round(left ? pt.x - 22 : pt.x + 22)}px, ${Math.round(pt.y)}px)` } : { visibility: 'hidden' }}>
      {children}
    </div>
  );
}

export function LiveMap({ vehicles, selectedId, onSelect, flyTarget, callout }) {
  const selected = vehicles.find((v) => v.veh_id === selectedId);
  return (
    <MapContainer center={ANN_ARBOR} zoom={12} className="map" preferCanvas={false} aria-label="Live map of vehicles">
      <KeepSized />
      <Basemap />
      <ZoomGuard />
      <FitFleetOnce vehicles={vehicles} />
      <FitFleetButton vehicles={vehicles} />
      <FlyTo target={flyTarget} />
      {vehicles.map((v) => {
        const sel = v.veh_id === selectedId;
        return (
          <Marker
            key={v.veh_id}
            position={[v.lat, v.lon]}
            icon={vehicleIcon(markerState(v), sel)}
            eventHandlers={{ click: () => onSelect(v.veh_id) }}
            keyboard={false}
            title={v.name}
            zIndexOffset={sel ? 1000 : v.rule_state === 'now' ? 500 : v.rule_state ? 400 : 0}
          />
        );
      })}
      {selected && callout && <CalloutOverlay lat={selected.lat} lon={selected.lon}>{callout}</CalloutOverlay>}
    </MapContainer>
  );
}

export function TripMap({ points, cursor }) {
  const c = useColors();
  const line = useMemo(() => points.map((p) => [p.lat, p.lon]), [points]);
  const brakes = useMemo(() => points.filter((p) => p.harsh_brake === 1), [points]);
  const current = points[cursor];
  return (
    <MapContainer center={line[0] || ANN_ARBOR} zoom={13} className="map" aria-label="Map of the trip route">
      <KeepSized />
      <Basemap />
      <FitBounds points={line} />
      <div className="map-key" aria-hidden="true"><span><i className="k start" />Start</span><span><i className="k end" />End</span><span><i className="k now" />Now</span><span><i className="k brake" />Harsh brake</span></div>
      <Polyline positions={line} pathOptions={{ color: c.series, weight: 4, opacity: 0.9 }} />
      {brakes.map((p) => (
        <CircleMarker key={p.ts} center={[p.lat, p.lon]} radius={7} pathOptions={{ color: c.stop, weight: 2, fillColor: c.panel, fillOpacity: 1 }}>
          <Tooltip>Harsh brake: {p.accel} km/h per second</Tooltip>
        </CircleMarker>
      ))}
      {line.length > 0 && <CircleMarker center={line[0]} radius={6} pathOptions={{ color: c.series, weight: 3, fillColor: c.panel, fillOpacity: 1 }}><Tooltip>Start</Tooltip></CircleMarker>}
      {line.length > 0 && <CircleMarker center={line[line.length - 1]} radius={6} pathOptions={{ color: c.ring, weight: 2, fillColor: c.series, fillOpacity: 1 }}><Tooltip>End</Tooltip></CircleMarker>}
      {current && (
        <CircleMarker center={[current.lat, current.lon]} radius={8} pathOptions={{ color: c.ring, weight: 3, fillColor: c.ink, fillOpacity: 1 }}><Tooltip>Now</Tooltip></CircleMarker>
      )}
    </MapContainer>
  );
}
