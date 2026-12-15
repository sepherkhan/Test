/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Full backend origin for an app wrapper, e.g. https://api.example.com. Empty = relative /api. */
  readonly VITE_API_BASE_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
