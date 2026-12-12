import { useEffect, useRef, useState } from 'react';
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Crosshair, Loader2, MapPin, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { TILE_ATTRIBUTION, TILE_URL, UGANDA_BOUNDS, UGANDA_CENTER, isInUganda, markerIcon } from './mapConfig';
import { geocodeAddress, type GeocodeResult } from './geocode';
import type { DirectoryOrganisationType } from '@/types/directory';

export interface LatLng { latitude: number; longitude: number }

/**
 * Lets an organisation place itself on the map: search its address, use the device location,
 * or click / drag the pin. Everything stays in the form until the registration is submitted.
 */
export function LocationPicker({ value, onChange, address, district, type }: {
  value: LatLng | null; onChange: (v: LatLng) => void; address: string; district: string; type?: DirectoryOrganisationType;
}) {
  const [busy, setBusy] = useState<'geocode' | 'device' | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [results, setResults] = useState<GeocodeResult[]>([]);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const set = (lat: number, lng: number) => onChange({ latitude: Number(lat.toFixed(6)), longitude: Number(lng.toFixed(6)) });

  const findAddress = async () => {
    if (!address.trim() && !district) { setMessage('Enter the physical address and district first.'); return; }
    abort.current?.abort();
    abort.current = new AbortController();
    setBusy('geocode'); setMessage(null); setResults([]);
    try {
      const found = await geocodeAddress(address, district, abort.current.signal);
      if (found.length === 0) setMessage('That address was not found on the map. Drag the pin or click the map to set your location.');
      else if (found.length === 1) { set(found[0]!.latitude, found[0]!.longitude); setMessage('Location found. Check the pin and drag it if it is not exactly right.'); }
      else setResults(found);
    } catch (err) {
      if ((err as Error).name !== 'AbortError') setMessage((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const useDevice = () => {
    if (!navigator.geolocation) { setMessage('This browser cannot share its location.'); return; }
    setBusy('device'); setMessage(null); setResults([]);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setBusy(null);
        if (!isInUganda(pos.coords.latitude, pos.coords.longitude)) { setMessage('Your current location is outside Uganda. Set the location on the map instead.'); return; }
        set(pos.coords.latitude, pos.coords.longitude);
        setMessage('Location set from this device. Only use this if you are at the organisation’s premises.');
      },
      () => { setBusy(null); setMessage('Your location could not be read. Set it on the map instead.'); },
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => void findAddress()} disabled={!!busy}>
          {busy === 'geocode' ? <Loader2 className="animate-spin" /> : <Search />} Find my address on the map
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={useDevice} disabled={!!busy}>
          {busy === 'device' ? <Loader2 className="animate-spin" /> : <Crosshair />} Use my current location
        </Button>
      </div>
      {results.length > 0 && (
        <ul className="divide-y divide-cream-200 overflow-hidden rounded-xl border border-cream-300 bg-white text-sm" aria-label="Matching places">
          {results.map((r) => (
            <li key={`${r.latitude},${r.longitude}`}>
              <button type="button" onClick={() => { set(r.latitude, r.longitude); setResults([]); setMessage('Location set. Drag the pin if it is not exactly right.'); }}
                className="flex w-full gap-2 px-3 py-2.5 text-left hover:bg-forest-50"><MapPin className="mt-0.5 size-4 shrink-0 text-forest-500" />{r.label}</button>
            </li>
          ))}
        </ul>
      )}
      {message && <p role="status" className="text-sm text-ink-muted">{message}</p>}
      <div role="region" aria-label="Choose your location on the map" className="isolate h-72 overflow-hidden rounded-2xl border border-cream-300 sm:h-80">
        <MapContainer center={value ? [value.latitude, value.longitude] : UGANDA_CENTER} zoom={value ? 15 : 7} minZoom={6}
          maxBounds={UGANDA_BOUNDS.pad(0.25)} className="size-full bg-cream-200">
          <TileLayer url={TILE_URL} attribution={TILE_ATTRIBUTION} maxZoom={19} />
          <ClickToPlace onPlace={set} />
          <FollowValue value={value} />
          {value && (
            <Marker position={[value.latitude, value.longitude]} icon={markerIcon(type ?? 'NGO', true)} draggable keyboard
              title="Your organisation's location" eventHandlers={{ dragend: (e) => { const p = (e.target as L.Marker).getLatLng(); set(p.lat, p.lng); } }} />
          )}
        </MapContainer>
      </div>
      <p className="text-xs text-ink-subtle">Click the map to place the pin, or drag it. Map data © OpenStreetMap contributors.</p>
    </div>
  );
}

function ClickToPlace({ onPlace }: { onPlace: (lat: number, lng: number) => void }) {
  useMapEvents({ click: (e) => { if (isInUganda(e.latlng.lat, e.latlng.lng)) onPlace(e.latlng.lat, e.latlng.lng); } });
  return null;
}

/** Moves the view when the location is set from outside the map (address search, typed coordinates). */
function FollowValue({ value }: { value: LatLng | null }) {
  const map = useMap();
  const lat = value?.latitude;
  const lng = value?.longitude;
  useEffect(() => {
    if (lat === undefined || lng === undefined) return;
    const target = L.latLng(lat, lng);
    if (!map.getBounds().contains(target) || map.getZoom() < 13) map.setView(target, Math.max(map.getZoom(), 15));
  }, [lat, lng, map]);
  return null;
}
