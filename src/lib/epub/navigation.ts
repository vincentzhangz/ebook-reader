import type { TocItem } from "../types";
import type { EpubArchive } from "./archive";
import type { EpubPackage } from "./package";
import { resolveHref } from "./paths";

function localName(el: Element): string {
  const raw = el.localName || el.tagName || "";
  return raw.replace(/^.*:/, "").toLowerCase();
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

function findChild(parent: Element, name: string): Element | null {
  const stack: Element[] = [...parent.children];
  while (stack.length) {
    const el = stack.shift()!;
    if (localName(el) === name) return el;
    stack.unshift(...el.children);
  }
  return null;
}

function isNavToc(el: Element): boolean {
  const type =
    el.getAttribute("epub:type") ??
    el.getAttributeNS("http://www.idpf.org/2007/ops", "type") ??
    el.getAttribute("type") ??
    "";
  return type.split(/\s+/).includes("toc");
}

function parseNavOl(ol: Element, basePath: string, prefix: string): TocItem[] {
  const items: TocItem[] = [];
  let i = 0;
  for (const child of ol.children) {
    if (localName(child) !== "li") continue;
    const a = [...child.children].find((c) => localName(c) === "a") ?? findChild(child, "a");
    const label = (a?.textContent ?? child.textContent ?? "Untitled").trim();
    const hrefAttr = a?.getAttribute("href") ?? "";
    const href = hrefAttr ? resolveHref(basePath, hrefAttr) : "";
    const nestedOl = [...child.children].find((c) => localName(c) === "ol");
    const id = `${prefix}-${i++}`;
    items.push({
      id,
      label: label || "Untitled",
      href,
      children: nestedOl ? parseNavOl(nestedOl, basePath, id) : undefined,
    });
  }
  return items;
}

function parseEpub3Nav(archive: EpubArchive, pkg: EpubPackage): TocItem[] | null {
  if (!pkg.tocHref) return null;
  const doc = archive.xml(pkg.tocHref);
  const root = doc.documentElement;
  if (!root) return null;
  const navs = findAll(root, "nav");
  const tocNav = navs.find(isNavToc) ?? navs[0];
  if (!tocNav) return null;
  const ol = findChild(tocNav, "ol");
  if (!ol) return null;
  return parseNavOl(ol, pkg.tocHref, "toc");
}

function parseNcx(archive: EpubArchive, pkg: EpubPackage): TocItem[] | null {
  if (!pkg.ncxHref) return null;
  const doc = archive.xml(pkg.ncxHref);
  const root = doc.documentElement;
  if (!root) return null;

  function walkNavPoints(parent: Element, prefix: string): TocItem[] {
    const items: TocItem[] = [];
    let i = 0;
    for (const child of parent.children) {
      if (localName(child) !== "navpoint") continue;
      let label = "";
      for (const c of child.children) {
        if (localName(c) === "navlabel") {
          for (const t of c.children) {
            if (localName(t) === "text") {
              label = (t.textContent ?? "").trim();
              break;
            }
          }
        }
      }
      if (!label) {
        const textEl = findChild(child, "text");
        label = (textEl?.textContent ?? "Untitled").trim();
      }

      let src = "";
      for (const c of child.children) {
        if (localName(c) === "content") {
          src = c.getAttribute("src") ?? "";
          break;
        }
      }
      const href = src ? resolveHref(pkg.ncxHref!, src) : "";
      const id = child.getAttribute("id") ?? `${prefix}-${i++}`;
      const nested = walkNavPoints(child, id);
      items.push({
        id,
        label: label || "Untitled",
        href,
        children: nested.length > 0 ? nested : undefined,
      });
    }
    return items;
  }

  const navMap = findChild(root, "navmap");
  if (!navMap) return null;
  return walkNavPoints(navMap, "ncx");
}

export function parseNavigation(archive: EpubArchive, pkg: EpubPackage): TocItem[] {
  return parseEpub3Nav(archive, pkg) ?? parseNcx(archive, pkg) ?? [];
}
