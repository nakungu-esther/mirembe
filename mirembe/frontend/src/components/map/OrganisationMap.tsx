import { useEffect, useMemo } from 'react';
import { Circle, MapContainer, Marker, TileLayer, Tooltip, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { APPROXIMATE_RADIUS_M, TILE_ATTRIBUTION, TILE_URL, TYPE_STYLE, UGANDA_BOUNDS, UGANDA_CENTER, markerIcon } from './mapConfig';
import { cn } from '@/lib/utils';
import type { DirectoryOrganisationType, PublicOrganisationSummary } from '@/types/directory';

interface Props {
  organisations: PublicOrganisationSummary[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  className?: string;
}

/**
 * Verified organisations on an OpenStreetMap base map. Exact locations are pins; approximate
 * locations (kept private for safety) are shaded areas with no pin at the real address.
 */
export function OrganisationMap({ organisations, selectedId, onSelect, className }: Props) {
  const located = useMemo(() => organisations.filter((o) => o.location), [organisations]);
  return (
    <div role="region" aria-label="Map of organisations" className={cn('isolate overflow-hidden', className)}>
      <MapContainer
        center={UGANDA_CENTER}
        zoom={7}
        minZoom={6}
        maxBounds={UGANDA_BOUNDS.pad(0.25)}
        maxBoundsViscosity={0.8}
        className="size-full bg-cream-200"
      >
        <TileLayer url={TILE_URL} attribution={TILE_ATTRIBUTION} maxZoom={18} />
        <FitToResults organisations={located} />
        <FocusSelected organisations={located} selectedId={selectedId} />
        <ClearOnBackgroundClick onClear={() => onSelect(null)} />
        {located.map((o) => {
          const loc = o.location!;
          const selected = o.id === selectedId;
          const select = { click: (e: L.LeafletMouseEvent) => { L.DomEvent.stopPropagation(e); onSelect(o.id); } };
          if (loc.precision === 'EXACT') {
            return (
              <Marker key={o.id} position={[loc.latitude, loc.longitude]} icon={markerIcon(o.type, selected)} title={o.name} alt={`${o.name}, ${TYPE_STYLE[o.type].label}`}
                zIndexOffset={selected ? 1000 : 0} eventHandlers={select} keyboard>
                <Tooltip direction="top" offset={[0, -36]} className="mirembe-tooltip">{o.name}</Tooltip>
              </Marker>
            );
          }
          const s = TYPE_STYLE[o.type];
          return (
            <Circle key={o.id} center={[loc.latitude, loc.longitude]} radius={APPROXIMATE_RADIUS_M} eventHandlers={select}
              pathOptions={{ color: s.fill, weight: selected ? 3 : 1.5, dashArray: '6 6', fillColor: s.fill, fillOpacity: selected ? 0.28 : 0.16 }}>
              <Tooltip sticky className="mirembe-tooltip">{o.name} · general area</Tooltip>
            </Circle>
          );
        })}
      </MapContainer>
    </div>
  );
}

/** Zooms to the current results whenever the set of results changes. */
function FitToResults({ organisations }: { organisations: PublicOrganisationSummary[] }) {
  const map = useMap();
  const key = organisations.map((o) => o.id).join(',');
  useEffect(() => {
    if (organisations.length === 0) {
      map.fitBounds(UGANDA_BOUNDS, { animate: false });
      return;
    }
    const bounds = L.latLngBounds(organisations.map((o) => [o.location!.latitude, o.location!.longitude] as [number, number]));
    map.fitBounds(bounds.pad(0.15), { maxZoom: 13, animate: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, map]);
  return null;
}

function FocusSelected({ organisations, selectedId }: { organisations: PublicOrganisationSummary[]; selectedId: string | null }) {
  const map = useMap();
  useEffect(() => {
    const o = organisations.find((x) => x.id === selectedId);
    if (!o?.location) return;
    const target = L.latLng(o.location.latitude, o.location.longitude);
    if (!map.getBounds().pad(-0.15).contains(target)) map.panTo(target, { animate: true });
  }, [selectedId, organisations, map]);
  return null;
}

function ClearOnBackgroundClick({ onClear }: { onClear: () => void }) {
  useMapEvents({ click: onClear });
  return null;
}

/** Key to the marker styles. */
export function MapLegend({ className }: { className?: string }) {
  return (
    <ul className={cn('flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-forest-900', className)} aria-label="Map key">
      {(Object.keys(TYPE_STYLE) as DirectoryOrganisationType[]).map((t) => (
        <li key={t} className="flex items-center gap-1.5">
          <span className="grid size-5 place-items-center rounded-full text-[10px] font-bold ring-2 ring-white" style={{ background: TYPE_STYLE[t].fill, color: TYPE_STYLE[t].text }}>{TYPE_STYLE[t].letter}</span>
          {TYPE_STYLE[t].label}
        </li>
      ))}
      <li className="flex items-center gap-1.5">
        <span className="size-5 rounded-full border-2 border-dashed border-forest-600 bg-forest-600/15" />
        General area only (location kept private)
      </li>
    </ul>
  );
}
