/// <reference types="vite/client" />

import type { DuebellApi } from '@shared/api'

declare global {
  interface Window {
    duebell?: DuebellApi
  }
}

export {}
