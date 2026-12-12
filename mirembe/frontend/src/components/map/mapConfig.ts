import L from 'leaflet';
import type { DirectoryOrganisationType } from '@/types/directory';

/**
 * Map tiles and geocoding. OpenStreetMap's public servers are fine for development and light use;
 * for production traffic set VITE_MAP_TILE_URL / VITE_GEOCODER_URL to a provider you have an agreement with.
 */
export const TILE_URL: string = import.meta.env.VITE_MAP_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const TILE_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
export const GEOCODER_URL: string = import.meta.env.VITE_GEOCODER_URL || 'https://nominatim.openstreetmap.org/search';

/** Uganda, with a little margin. The map opens here and cannot be panned far away. */
export const UGANDA_BOUNDS = L.latLngBounds([-1.6, 29.4], [4.4, 35.1]);
export const UGANDA_CENTER: [number, number] = [1.37, 32.29];
export const isInUganda = (lat: number, lng: number) => UGANDA_BOUNDS.contains([lat, lng]);

/** Radius drawn around an approximate location: the exact point is never shown. */
export const APPROXIMATE_RADIUS_M = 2500;

/** Colour + letter per type, so markers differ by more than colour alone. */
export const TYPE_STYLE: Record<DirectoryOrganisationType, { fill: string; text: string; letter: string; label: string }> = {
  NGO: { fill: '#145C43', text: '#FFFFFF', letter: 'N', label: 'NGO' },
  CBO: { fill: '#E99A45', text: '#103D30', letter: 'C', label: 'CBO' },
  REHABILITATION_CENTRE: { fill: '#252A27', text: '#FFFFFF', letter: 'R', label: 'Rehabilitation centre' },
};

const iconCache = new Map<string, L.DivIcon>();
/** A pin with the type's colour and letter. Selected pins are larger and outlined. */
export function markerIcon(type: DirectoryOrganisationType, selected = false): L.DivIcon {
  const key = `${type}-${selected}`;
  const cached = iconCache.get(key);
  if (cached) return cached;
  const s = TYPE_STYLE[type];
  const w = selected ? 40 : 32;
  const h = Math.round(w * 1.3);
  const icon = L.divIcon({
    className: 'mirembe-marker',
    iconSize: [w, h],
    iconAnchor: [w / 2, h],
    popupAnchor: [0, -h + 6],
    html: `<svg width="${w}" height="${h}" viewBox="0 0 32 42" aria-hidden="true" style="filter: drop-shadow(0 2px 3px rgb(16 61 48 / .35))">
      <path d="M16 1C7.7 1 1 7.6 1 15.8 1 27 16 41 16 41s15-14 15-25.2C31 7.6 24.3 1 16 1z" fill="${s.fill}" stroke="${selected ? '#E99A45' : '#FFFFFF'}" stroke-width="${selected ? 3 : 2}"/>
      <circle cx="16" cy="15.5" r="9" fill="${s.text === '#FFFFFF' ? 'rgb(255 255 255 / .16)' : 'rgb(255 255 255 / .45)'}"/>
      <text x="16" y="20" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-size="13" font-weight="700" fill="${s.text}">${s.letter}</text>
    </svg>`,
  });
  iconCache.set(key, icon);
  return icon;
}
