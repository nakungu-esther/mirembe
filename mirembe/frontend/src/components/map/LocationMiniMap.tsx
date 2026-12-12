import { Circle, MapContainer, Marker, TileLayer } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { APPROXIMATE_RADIUS_M, TILE_ATTRIBUTION, TILE_URL, TYPE_STYLE, markerIcon } from './mapConfig';
import type { DirectoryOrganisationType, PublicLocation } from '@/types/directory';

/** A small, static map of one organisation. Approximate locations show only an area. */
export default function LocationMiniMap({ location, type, name }: { location: PublicLocation; type: DirectoryOrganisationType; name: string }) {
  const exact = location.precision === 'EXACT';
  return (
    <div role="region" aria-label={`Map showing where ${name} is`} className="isolate h-48 overflow-hidden rounded-xl border border-cream-300">
      <MapContainer center={[location.latitude, location.longitude]} zoom={exact ? 15 : 12} scrollWheelZoom={false} dragging={false}
        className="size-full bg-cream-200">
        <TileLayer url={TILE_URL} attribution={TILE_ATTRIBUTION} />
        {exact
          ? <Marker position={[location.latitude, location.longitude]} icon={markerIcon(type)} title={name} />
          : <Circle center={[location.latitude, location.longitude]} radius={APPROXIMATE_RADIUS_M} pathOptions={{ color: TYPE_STYLE[type].fill, dashArray: '6 6', fillOpacity: 0.18, weight: 1.5 }} />}
      </MapContainer>
    </div>
  );
}
