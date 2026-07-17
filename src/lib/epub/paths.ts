/** Normalize EPUB zip paths: decode, strip leading ./, unify separators. */
export function normalizePath(path: string): string {
  let p = path.replace(/\\/g, "/").trim();
  try {
    p = decodeURIComponent(p);
  } catch {
    // keep raw
  }
  p = p.replace(/^\.\//, "");
  while (p.startsWith("/")) p = p.slice(1);
  return p;
}

/** Resolve a relative href against a base file path inside the archive. */
export function resolveHref(basePath: string, href: string): string {
  const [pathPart, hash] = href.split("#");
  const raw = pathPart ?? "";
  if (!raw) return hash ? `${normalizePath(basePath)}#${hash}` : normalizePath(basePath);

  if (/^(https?:|data:|blob:|mailto:)/i.test(raw)) {
    return href;
  }

  const baseDir = normalizePath(basePath).split("/").slice(0, -1);
  const parts = normalizePath(raw).split("/");
  const stack = [...baseDir];
  for (const part of parts) {
    if (!part || part === ".") continue;
    if (part === "..") {
      stack.pop();
      continue;
    }
    stack.push(part);
  }
  const resolved = stack.join("/");
  return hash ? `${resolved}#${hash}` : resolved;
}

export function stripHash(href: string): string {
  return href.split("#")[0] ?? href;
}

export function mimeFromPath(path: string): string {
  const lower = path.toLowerCase();
  if (lower.endsWith(".xhtml") || lower.endsWith(".html") || lower.endsWith(".htm"))
    return "application/xhtml+xml";
  if (lower.endsWith(".css")) return "text/css";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".gif")) return "image/gif";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".svg")) return "image/svg+xml";
  if (lower.endsWith(".ttf")) return "font/ttf";
  if (lower.endsWith(".otf")) return "font/otf";
  if (lower.endsWith(".woff")) return "font/woff";
  if (lower.endsWith(".woff2")) return "font/woff2";
  if (lower.endsWith(".ncx")) return "application/x-dtbncx+xml";
  return "application/octet-stream";
}
