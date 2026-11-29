/**
 * API origin resolution. Same-origin by default (Vite dev proxy / Express
 * static build). Set VITE_API_BASE_URL to an HTTPS tunnel when the UI is served
 * from a static preview that has no /api proxy.
 */
const configured = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';

export const API_BASE = configured.replace(/\/$/, '');

export function apiUrl(path: string): string {
  const clean = path.replace(/^\//, '');
  if (API_BASE) return `${API_BASE}/${clean}`;
  const base = import.meta.env.BASE_URL || '/';
  return `${base.replace(/\/$/, '')}/${clean}`;
}
