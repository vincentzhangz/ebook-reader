import { unzipSync } from "fflate";
import { normalizePath } from "./paths";

export class EpubArchive {
  private files: Map<string, Uint8Array>;
  private lowerIndex: Map<string, string>;

  private constructor(files: Map<string, Uint8Array>) {
    this.files = files;
    this.lowerIndex = new Map();
    for (const key of files.keys()) {
      this.lowerIndex.set(key.toLowerCase(), key);
    }
  }

  static fromBytes(bytes: Uint8Array): EpubArchive {
    const unzipped = unzipSync(bytes);
    const files = new Map<string, Uint8Array>();
    for (const [rawPath, data] of Object.entries(unzipped)) {
      const path = normalizePath(rawPath);
      if (!path || path.endsWith("/")) continue;
      files.set(path, data);
    }
    return new EpubArchive(files);
  }

  has(path: string): boolean {
    return this.resolveKey(path) !== undefined;
  }

  file(path: string): Uint8Array | undefined {
    const key = this.resolveKey(path);
    return key ? this.files.get(key) : undefined;
  }

  text(path: string): string {
    const data = this.file(path);
    if (!data) throw new Error(`Missing EPUB file: ${path}`);
    return new TextDecoder("utf-8").decode(data);
  }

  xml(path: string): Document {
    const text = this.text(path);
    // Prefer HTML parsing for XHTML chapters so browser/linkedom behave consistently;
    // OPF/NCX/container are still well-formed enough for HTML mode.
    if (/\.x?html?$/i.test(path)) {
      return new DOMParser().parseFromString(text, "text/html");
    }
    const doc = new DOMParser().parseFromString(text, "application/xml");
    const err = doc.querySelector("parsererror");
    if (err) {
      return new DOMParser().parseFromString(text, "text/html");
    }
    return doc;
  }

  private resolveKey(path: string): string | undefined {
    const normalized = normalizePath(path);
    if (this.files.has(normalized)) return normalized;
    return this.lowerIndex.get(normalized.toLowerCase());
  }
}
