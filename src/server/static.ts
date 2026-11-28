import { extname, join, normalize, sep } from "node:path";

/** MIME types for the static assets the client build produces. */
const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".map": "application/json"
};

export function mimeFor(path: string): string {
  return MIME[extname(path).toLowerCase()] ?? "application/octet-stream";
}

/**
 * Resolve a URL path inside `root`, rejecting traversal.
 * Returns null for anything that escapes the root.
 */
export function resolveSafePath(root: string, urlPath: string): string | null {
  const clean = decodeURIComponent(urlPath.split("?")[0]);
  if (clean.includes("\0")) return null;
  const resolved = normalize(join(root, clean));
  const rootWithSep = root.endsWith(sep) ? root : root + sep;
  if (resolved !== root && !resolved.startsWith(rootWithSep)) return null;
  return resolved;
}
