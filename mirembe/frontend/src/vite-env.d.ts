/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_CONTACT_EMAIL?: string;
  readonly VITE_CONTACT_PHONE?: string;
  readonly VITE_CONTACT_ADDRESS?: string;
  readonly VITE_MAP_TILE_URL?: string;
  readonly VITE_GEOCODER_URL?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
