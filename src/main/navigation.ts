const LOOPBACK = new Set(['localhost', '127.0.0.1', '::1'])

// Packaged builds always load the local file. In development, only a loopback
// renderer URL is accepted, so the privileged preload cannot be pointed at
// another site.
export function rendererDevUrl(
  packaged: boolean,
  envValue: string | undefined
): string | undefined {
  if (packaged || !envValue) return undefined
  try {
    const url = new URL(envValue)
    const loopback = url.protocol === 'http:' || url.protocol === 'https:'
    if (!loopback || !LOOPBACK.has(url.hostname)) return undefined
    return url.href
  } catch {
    return undefined
  }
}

export function allowsNavigation(devUrl: string | undefined, target: string): boolean {
  if (!devUrl) return false
  try {
    return new URL(target).origin === new URL(devUrl).origin
  } catch {
    return false
  }
}
