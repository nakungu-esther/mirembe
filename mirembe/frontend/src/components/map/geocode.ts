import { GEOCODER_URL, isInUganda } from './mapConfig';

export interface GeocodeResult { latitude: number; longitude: number; label: string }

/**
 * Turns an address into coordinates (Nominatim-compatible API). Called only when the user asks,
 * never on every keystroke, and limited to Uganda. Returns [] when nothing is found.
 */
export async function geocodeAddress(address: string, district: string, signal?: AbortSignal): Promise<GeocodeResult[]> {
  const q = [address, district, 'Uganda'].filter((x) => x && x.trim()).join(', ');
  const url = new URL(GEOCODER_URL);
  url.search = new URLSearchParams({ q, format: 'jsonv2', limit: '5', countrycodes: 'ug', addressdetails: '0' }).toString();
  const res = await fetch(url, { signal, headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(res.status === 429 ? 'The address search is busy. Wait a moment and try again.' : 'The address search is not available right now.');
  const rows = (await res.json()) as { lat: string; lon: string; display_name: string }[];
  return rows
    .map((r) => ({ latitude: Number(r.lat), longitude: Number(r.lon), label: r.display_name }))
    .filter((r) => Number.isFinite(r.latitude) && Number.isFinite(r.longitude) && isInUganda(r.latitude, r.longitude));
}
