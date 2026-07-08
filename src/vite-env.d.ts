/// <reference types="vite/client" />

import type { LocalDocsApi } from "../electron/preload";

declare global {
  interface Window {
    localDocs: LocalDocsApi;
  }
}

