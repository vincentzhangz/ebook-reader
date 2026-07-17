import type { EpubArchive } from "./archive";
import { normalizePath, resolveHref } from "./paths";

export interface ManifestItem {
  id: string;
  href: string;
  mediaType: string;
  properties: string[];
}

export interface SpineItem {
  id: string;
  idref: string;
  href: string;
  mediaType: string;
  index: number;
  linear: boolean;
}

export interface EpubMetadata {
  title: string;
  creator: string;
  language?: string;
  coverHref?: string;
}

export interface EpubPackage {
  opfPath: string;
  opfDir: string;
  metadata: EpubMetadata;
  manifest: Map<string, ManifestItem>;
  manifestByHref: Map<string, ManifestItem>;
  spine: SpineItem[];
  tocHref?: string;
  ncxHref?: string;
}

function localName(el: Element): string {
  // Some XML DOMs leave the prefix in localName (e.g. "dc:title").
  const raw = el.localName || el.tagName || "";
  return raw.replace(/^.*:/, "").toLowerCase();
}

function textContent(el: Element | null | undefined): string {
  return (el?.textContent ?? "").trim();
}

/** Depth-first search — avoids getElementsByTagName('*') which some XML DOMs leave empty. */
function findChild(parent: Element | Document, name: string): Element | null {
  const root = parent instanceof Document ? parent.documentElement : parent;
  if (!root) return null;
  if (parent instanceof Element && localName(parent) === name) return parent;
  const stack: Element[] = [...root.children];
  while (stack.length) {
    const el = stack.shift()!;
    if (localName(el) === name) return el;
    stack.unshift(...el.children);
  }
  return null;
}

function findDirectChildren(parent: Element, name: string): Element[] {
  return [...parent.children].filter((c) => localName(c) === name);
}

function findAll(parent: Element, name: string): Element[] {
  const out: Element[] = [];
  const stack: Element[] = [...parent.children];
  while (stack.length) {
    const el = stack.shift()!;
    if (localName(el) === name) out.push(el);
    stack.unshift(...el.children);
  }
  return out;
}

export function parsePackage(archive: EpubArchive): EpubPackage {
  const container = archive.xml("META-INF/container.xml");
  const rootfile = findChild(container, "rootfile") ?? container.querySelector("rootfile");
  const opfPathRaw = rootfile?.getAttribute("full-path") ?? rootfile?.getAttribute("fullpath");
  if (!opfPathRaw) {
    throw new Error("EPUB container.xml missing rootfile full-path");
  }
  const opfPath = normalizePath(opfPathRaw);
  const opfDir = opfPath.includes("/") ? opfPath.slice(0, opfPath.lastIndexOf("/") + 1) : "";

  const opf = archive.xml(opfPath);
  const packageEl = findChild(opf, "package") ?? opf.documentElement;
  if (!packageEl) throw new Error("Invalid OPF: no package element");

  const metadataEl = findChild(packageEl, "metadata");
  const manifestEl = findChild(packageEl, "manifest");
  const spineEl = findChild(packageEl, "spine");
  if (!manifestEl || !spineEl) {
    throw new Error("Invalid OPF: missing manifest or spine");
  }

  const title = textContent(metadataEl ? findChild(metadataEl, "title") : null) || "Untitled EPUB";
  const creator =
    textContent(metadataEl ? findChild(metadataEl, "creator") : null) || "Unknown author";
  const language = textContent(metadataEl ? findChild(metadataEl, "language") : null) || undefined;

  const manifest = new Map<string, ManifestItem>();
  const manifestByHref = new Map<string, ManifestItem>();
  const itemEls = findDirectChildren(manifestEl, "item");
  const items = itemEls.length > 0 ? itemEls : findAll(manifestEl, "item");

  for (const item of items) {
    const id = item.getAttribute("id") ?? "";
    const hrefAttr = item.getAttribute("href") ?? "";
    if (!id || !hrefAttr) continue;
    const href = resolveHref(opfPath, hrefAttr);
    const mediaType = item.getAttribute("media-type") ?? "application/octet-stream";
    const properties = (item.getAttribute("properties") ?? "").split(/\s+/).filter(Boolean);
    const entry: ManifestItem = { id, href, mediaType, properties };
    manifest.set(id, entry);
    manifestByHref.set(normalizePath(href), entry);
  }

  let coverHref: string | undefined;
  for (const item of manifest.values()) {
    if (item.properties.includes("cover-image")) {
      coverHref = item.href;
      break;
    }
  }
  if (!coverHref && metadataEl) {
    for (const meta of findAll(metadataEl, "meta")) {
      const name = meta.getAttribute("name") ?? meta.getAttribute("property");
      if (name === "cover") {
        const content = meta.getAttribute("content") ?? textContent(meta);
        const coverItem = content ? manifest.get(content) : undefined;
        if (coverItem) {
          coverHref = coverItem.href;
          break;
        }
      }
    }
  }

  let tocHref: string | undefined;
  let ncxHref: string | undefined;
  for (const item of manifest.values()) {
    if (item.properties.includes("nav")) tocHref = item.href;
    if (item.mediaType === "application/x-dtbncx+xml" || item.href.toLowerCase().endsWith(".ncx")) {
      ncxHref = item.href;
    }
  }
  const spineTocId = spineEl.getAttribute("toc");
  if (spineTocId && manifest.has(spineTocId)) {
    ncxHref = manifest.get(spineTocId)!.href;
  }

  const spine: SpineItem[] = [];
  const itemrefs = findDirectChildren(spineEl, "itemref");
  const refs = itemrefs.length > 0 ? itemrefs : findAll(spineEl, "itemref");
  for (const ref of refs) {
    const idref = ref.getAttribute("idref") ?? "";
    const item = manifest.get(idref);
    if (!item) continue;
    const linear = (ref.getAttribute("linear") ?? "yes") !== "no";
    spine.push({
      id: idref,
      idref,
      href: item.href,
      mediaType: item.mediaType,
      index: spine.length,
      linear,
    });
  }

  return {
    opfPath,
    opfDir,
    metadata: { title, creator, language, coverHref },
    manifest,
    manifestByHref,
    spine,
    tocHref,
    ncxHref,
  };
}
