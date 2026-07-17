import type { EpubArchive } from "./archive";
import { normalizePath, resolveHref, stripHash } from "./paths";
import type { ResourceStore } from "./resources";

const CSS_URL_RE = /url\(\s*(["']?)([^"')]+)\1\s*\)/gi;

function rewriteCssUrls(css: string, fromPath: string, resources: ResourceStore): string {
  return css.replace(CSS_URL_RE, (match, _q, url: string) => {
    const trimmed = url.trim();
    if (!trimmed || /^(https?:|data:|blob:|#)/i.test(trimmed)) return match;
    const blob = resources.resolveUrl(fromPath, trimmed);
    if (!blob) return match;
    return `url("${blob}")`;
  });
}

function loadStylesheet(
  archive: EpubArchive,
  resources: ResourceStore,
  chapterPath: string,
  href: string,
): string {
  const path = stripHash(resolveHref(chapterPath, href));
  try {
    const css = archive.text(path);
    return rewriteCssUrls(css, path, resources);
  } catch {
    return "";
  }
}

function getAttr(el: Element, names: string[]): string | null {
  for (const name of names) {
    const v = el.getAttribute(name);
    if (v) return v;
    // namespaced
    if (name.includes(":")) {
      const local = name.split(":")[1]!;
      const v2 = el.getAttributeNS("http://www.w3.org/1999/xlink", local);
      if (v2) return v2;
    }
  }
  return null;
}

function setAttr(el: Element, names: string[], value: string): void {
  // Prefer the first existing attr, else set the first name
  for (const name of names) {
    if (el.hasAttribute(name)) {
      el.setAttribute(name, value);
      return;
    }
    if (name === "xlink:href") {
      if (el.hasAttributeNS("http://www.w3.org/1999/xlink", "href")) {
        el.setAttributeNS("http://www.w3.org/1999/xlink", "href", value);
        return;
      }
    }
  }
  const first = names[0]!;
  if (first === "xlink:href") {
    el.setAttributeNS("http://www.w3.org/1999/xlink", "xlink:href", value);
  } else {
    el.setAttribute(first, value);
  }
}

export function loadChapterHtml(
  archive: EpubArchive,
  resources: ResourceStore,
  chapterHref: string,
): string {
  const path = normalizePath(stripHash(chapterHref));
  const raw = archive.text(path);

  // Parse as HTML so we get a body; XHTML works via text/html in browsers
  const doc = new DOMParser().parseFromString(raw, "text/html");

  const styleChunks: string[] = [];

  // Collect linked stylesheets
  doc.querySelectorAll('link[rel="stylesheet"], link[type="text/css"]').forEach((link) => {
    const href = link.getAttribute("href");
    if (href) {
      const css = loadStylesheet(archive, resources, path, href);
      if (css) styleChunks.push(css);
    }
    link.remove();
  });

  // Inline <style> blocks with rewritten urls
  doc.querySelectorAll("style").forEach((style) => {
    const css = rewriteCssUrls(style.textContent ?? "", path, resources);
    if (css.trim()) styleChunks.push(css);
    style.remove();
  });

  // Rewrite images
  doc.querySelectorAll("img[src]").forEach((img) => {
    const src = img.getAttribute("src");
    if (!src) return;
    const url = resources.resolveUrl(path, src);
    if (url) img.setAttribute("src", url);
  });

  // SVG <image href> / xlink:href (common for cover/title pages)
  doc.querySelectorAll("image").forEach((image) => {
    const href = getAttr(image, ["href", "xlink:href"]);
    if (!href) return;
    const url = resources.resolveUrl(path, href);
    if (url) setAttr(image, ["href", "xlink:href"], url);
  });

  // <svg><use> rarely needed; skip

  // Video/audio sources
  doc.querySelectorAll("source[src], video[src], audio[src]").forEach((el) => {
    const src = el.getAttribute("src");
    if (!src) return;
    const url = resources.resolveUrl(path, src);
    if (url) el.setAttribute("src", url);
  });

  const body = doc.body;
  if (!body) return "<p></p>";

  const injected =
    styleChunks.length > 0
      ? `<style data-epub-injected="true">${styleChunks.join("\n")}</style>`
      : "";

  return injected + body.innerHTML;
}

export function sanitizeEpubHtml(html: string): string {
  const doc = new DOMParser().parseFromString(`<div id="root">${html}</div>`, "text/html");
  doc.querySelectorAll("script, iframe, object, embed").forEach((n) => n.remove());
  doc.querySelectorAll("*").forEach((el) => {
    [...el.attributes].forEach((attr) => {
      if (/^on/i.test(attr.name) || attr.name === "srcdoc") {
        el.removeAttribute(attr.name);
      }
    });
    if (el instanceof HTMLElement) {
      if (el.style.position === "absolute" || el.style.position === "fixed") {
        el.style.position = "static";
      }
      if (el.style.transform) {
        el.style.transform = "none";
      }
      const ml = parseFloat(el.style.marginLeft || "0");
      const pl = parseFloat(el.style.paddingLeft || "0");
      if (ml < 0) el.style.marginLeft = "0";
      if (pl < 0) el.style.paddingLeft = "0";
      el.style.columnCount = "";
      el.style.columnWidth = "";
      el.style.columns = "";
      el.style.maxWidth = "100%";
    }
  });
  return doc.querySelector("#root")?.innerHTML ?? html;
}
