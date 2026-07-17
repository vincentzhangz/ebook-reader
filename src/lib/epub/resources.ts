import type { EpubArchive } from "./archive";
import type { EpubPackage } from "./package";
import { mimeFromPath, normalizePath, resolveHref, stripHash } from "./paths";

export class ResourceStore {
  private urls = new Map<string, string>();
  private destroyed = false;

  constructor(
    private archive: EpubArchive,
    private pkg: EpubPackage,
  ) {}

  /** Resolve a relative href from a chapter into a blob URL (or absolute URL). */
  resolveUrl(fromPath: string, href: string): string {
    if (!href || /^(https?:|data:|blob:|mailto:|#)/i.test(href)) {
      return href;
    }
    const resolved = stripHash(resolveHref(fromPath, href));
    return this.urlForPath(resolved);
  }

  urlForPath(path: string): string {
    if (this.destroyed) return "";
    const key = normalizePath(path);
    const existing = this.urls.get(key);
    if (existing) return existing;

    const data = this.archive.file(key);
    if (!data) return "";

    const manifest = this.pkg.manifestByHref.get(key);
    const mime = manifest?.mediaType || mimeFromPath(key);
    // Copy into a fresh buffer so Blob gets a real ArrayBuffer
    const copy = new Uint8Array(data.byteLength);
    copy.set(data);
    const blob = new Blob([copy], { type: mime });
    const url = URL.createObjectURL(blob);
    this.urls.set(key, url);
    return url;
  }

  destroy(): void {
    this.destroyed = true;
    for (const url of this.urls.values()) {
      URL.revokeObjectURL(url);
    }
    this.urls.clear();
  }
}
