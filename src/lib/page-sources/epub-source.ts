import { EpubBook } from "../epub";
import { sanitizeEpubHtml } from "../epub/chapter";
import type { BookProgress, PageSource, ReaderSettings, TocItem } from "../types";
import { DEFAULT_READER_SETTINGS, fontFamilyCss, themeTokens } from "../types";

interface ChapterPages {
  chapterIndex: number;
  pages: HTMLElement[];
  offsets: number[];
}

export class EpubPageSource implements PageSource {
  toc: TocItem[] = [];
  private book: EpubBook;
  private width: number;
  private height: number;
  private settings: ReaderSettings;
  private chapters = new Map<number, ChapterPages>();
  private flatPages: { chapterIndex: number; localIndex: number }[] = [];
  private destroyed = false;
  private measureHost: HTMLDivElement;

  private constructor(
    book: EpubBook,
    toc: TocItem[],
    width: number,
    height: number,
    settings: ReaderSettings,
  ) {
    this.book = book;
    this.toc = toc;
    this.width = width;
    this.height = height;
    this.settings = settings;
    this.measureHost = document.createElement("div");
    this.measureHost.setAttribute("aria-hidden", "true");
    this.measureHost.style.cssText =
      "position:absolute;left:-99999px;top:0;visibility:hidden;pointer-events:none;";
    document.body.appendChild(this.measureHost);
  }

  static async create(
    bytes: Uint8Array,
    width: number,
    height: number,
    settings: ReaderSettings = DEFAULT_READER_SETTINGS,
  ): Promise<EpubPageSource> {
    const book = EpubBook.open(bytes);
    const source = new EpubPageSource(book, book.toc, width, height, settings);
    await source.ensureChapter(0);
    if (book.spine.length > 1) await source.ensureChapter(1);
    source.rebuildFlatIndex();
    return source;
  }

  get pageCount() {
    if (this.flatPages.length === 0) return 1;
    const knownChapters = this.chapters.size;
    if (knownChapters >= this.book.spine.length) return this.flatPages.length;
    const avg = this.flatPages.length / Math.max(1, knownChapters) || 1;
    const remaining = this.book.spine.length - knownChapters;
    return Math.max(this.flatPages.length, Math.ceil(this.flatPages.length + remaining * avg));
  }

  getSettings(): ReaderSettings {
    return this.settings;
  }

  async prepare(centerIndex: number): Promise<void> {
    if (this.destroyed) return;

    while (
      this.flatPages.length <= centerIndex + 4 &&
      this.chapters.size < this.book.spine.length
    ) {
      const next = this.nextUnpaginatedChapter();
      if (next < 0) break;
      await this.ensureChapter(next);
      this.rebuildFlatIndex();
    }

    const entry = this.flatPages[Math.min(centerIndex, this.flatPages.length - 1)];
    if (!entry) return;

    for (let c = entry.chapterIndex - 1; c <= entry.chapterIndex + 1; c++) {
      if (c >= 0 && c < this.book.spine.length) {
        await this.ensureChapter(c);
      }
    }
    this.rebuildFlatIndex();
  }

  getPageElement(index: number): HTMLElement {
    const entry = this.flatPages[index];
    const theme = themeTokens(this.settings.themeId);
    const fontCss = fontFamilyCss(this.settings.fontFamily);
    const bold = this.settings.boldText || theme.forceBold ? "700" : "400";

    if (!entry) {
      const wrapper = document.createElement("div");
      wrapper.className = "epub-page";
      wrapper.style.cssText = `
        width:100%;height:100%;overflow:hidden;background:${theme.background};
        color:${theme.foreground};box-sizing:border-box;
        font-family:${fontCss};font-size:${this.settings.fontSize}px;line-height:${this.settings.lineHeight};
        font-weight:${bold};
      `;
      wrapper.innerHTML = `<div style="padding:2rem;opacity:0.5">Loading…</div>`;
      void this.prepare(index).then(() => {
        if (this.destroyed) return;
        const refreshed = this.getPageElement(index);
        wrapper.replaceWith(refreshed);
      });
      return wrapper;
    }

    const chapter = this.chapters.get(entry.chapterIndex);
    const page = chapter?.pages[entry.localIndex];
    if (!page) {
      const wrapper = document.createElement("div");
      wrapper.style.cssText = `width:100%;height:100%;background:${theme.background};`;
      return wrapper;
    }

    const clone = page.cloneNode(true) as HTMLElement;
    clone.style.width = "100%";
    clone.style.height = "100%";
    return clone;
  }

  getProgress(pageIndex: number): BookProgress {
    const entry = this.flatPages[pageIndex];
    const chapter = entry ? this.chapters.get(entry.chapterIndex) : undefined;
    return {
      pageIndex,
      chapterIndex: entry?.chapterIndex ?? 0,
      chapterOffset: chapter?.offsets[entry?.localIndex ?? 0] ?? 0,
      updatedAt: new Date().toISOString(),
    };
  }

  pageIndexForToc(href: string): number | undefined {
    const clean = href.split("#")[0] ?? href;
    const chapterIndex = this.book.spine.findIndex(
      (s) =>
        s.href === href || s.href === clean || s.href.endsWith(clean) || clean.endsWith(s.href),
    );
    if (chapterIndex < 0) return undefined;
    const idx = this.flatPages.findIndex((p) => p.chapterIndex === chapterIndex);
    return idx >= 0 ? idx : undefined;
  }

  async resize(width: number, height: number, restore?: BookProgress): Promise<number> {
    this.width = width;
    this.height = height;
    return this.repaginate(restore);
  }

  async applySettings(settings: ReaderSettings, restore?: BookProgress): Promise<number> {
    this.settings = settings;
    return this.repaginate(restore);
  }

  destroy(): void {
    this.destroyed = true;
    this.chapters.clear();
    this.flatPages = [];
    this.measureHost.remove();
    this.book.destroy();
  }

  private async repaginate(restore?: BookProgress): Promise<number> {
    const chapterIndex = restore?.chapterIndex ?? 0;
    const chapterOffset = restore?.chapterOffset ?? 0;

    // Non-destructive: keep already-paginated chapters so a resize/settings
    // change never wipes later chapters (which would reset the visible page
    // back to the start). Only ensure the chapter we're restoring into.
    await this.ensureChapter(chapterIndex);
    this.rebuildFlatIndex();

    const chapter = this.chapters.get(chapterIndex);
    let local = 0;
    if (chapter && chapter.offsets.length > 0) {
      for (let i = 0; i < chapter.offsets.length; i++) {
        if ((chapter.offsets[i] ?? 0) <= chapterOffset) local = i;
      }
    }

    const exact = this.flatPages.findIndex(
      (p) => p.chapterIndex === chapterIndex && p.localIndex === local,
    );
    if (exact >= 0) return exact;

    const chapterStart = this.flatPages.findIndex((p) => p.chapterIndex === chapterIndex);
    return chapterStart >= 0 ? chapterStart : this.flatPages.length - 1;
  }

  private nextUnpaginatedChapter(): number {
    for (let i = 0; i < this.book.spine.length; i++) {
      if (!this.chapters.has(i)) return i;
    }
    return -1;
  }

  private rebuildFlatIndex() {
    const flat: { chapterIndex: number; localIndex: number }[] = [];
    const sorted = [...this.chapters.keys()].sort((a, b) => a - b);
    for (const chapterIndex of sorted) {
      const chapter = this.chapters.get(chapterIndex)!;
      for (let localIndex = 0; localIndex < chapter.pages.length; localIndex++) {
        flat.push({ chapterIndex, localIndex });
      }
    }
    this.flatPages = flat;
  }

  private async ensureChapter(chapterIndex: number): Promise<void> {
    if (this.chapters.has(chapterIndex) || this.destroyed) return;
    const item = this.book.spine[chapterIndex];
    if (!item) return;

    let html: string;
    try {
      html = this.book.loadChapterHtml(chapterIndex);
    } catch {
      this.chapters.set(chapterIndex, {
        chapterIndex,
        pages: [emptyPage()],
        offsets: [0],
      });
      return;
    }

    const paginated = paginateHtml(html, this.width, this.height, this.measureHost, this.settings);
    this.chapters.set(chapterIndex, {
      chapterIndex,
      pages: paginated.pages,
      offsets: paginated.offsets,
    });
  }
}

function emptyPage(): HTMLElement {
  const el = document.createElement("div");
  el.style.cssText = "padding:1.5rem;height:100%;box-sizing:border-box;";
  return el;
}

function typographyCss(settings: ReaderSettings): string {
  const theme = themeTokens(settings.themeId);
  const fontCss = fontFamilyCss(settings.fontFamily);
  const bold = settings.boldText || theme.forceBold ? "700" : "400";
  return `
    font-family:${fontCss};
    font-size:${settings.fontSize}px;
    line-height:${settings.lineHeight};
    font-weight:${bold};
    letter-spacing:${settings.letterSpacing}em;
    word-spacing:${settings.wordSpacing}em;
    color:${theme.foreground};
  `;
}

function readSafeInset(side: "top" | "bottom"): number {
  const el = document.createElement("div");
  el.style.cssText = `position:absolute;visibility:hidden;pointer-events:none;padding-${side}:env(safe-area-inset-${side}, 0px);`;
  document.body.appendChild(el);
  const value = parseFloat(getComputedStyle(el).getPropertyValue(`padding-${side}`)) || 0;
  el.remove();
  return value;
}

function isCoverLike(measure: HTMLElement, contentHeight: number): boolean {
  const total = measure.scrollHeight;
  if (total > contentHeight * 0.92) return false;
  const textLen = (measure.textContent ?? "").replace(/\s+/g, "").length;
  const mediaCount = measure.querySelectorAll("img, svg").length;
  if (mediaCount === 0) return false;
  // Cover / title spreads: image-led and short enough to fit one page.
  return textLen < 480 || total < contentHeight * 0.75;
}

function paginateHtml(
  html: string,
  width: number,
  height: number,
  host: HTMLDivElement,
  settings: ReaderSettings,
): { pages: HTMLElement[]; offsets: number[] } {
  const padX = 20;
  const safeTop = readSafeInset("top");
  const safeBottom = readSafeInset("bottom");
  // Extra top margin under notch / Dynamic Island.
  const padTop = Math.max(48, Math.round(safeTop + 28));
  const padBottom = Math.max(24, Math.round(safeBottom + 16));
  const pageWidth = Math.max(200, width);
  const pageHeight = Math.max(280, height);
  const contentWidth = pageWidth - padX * 2;
  const rawContentHeight = pageHeight - padTop - padBottom;
  const linePx = Math.max(1, settings.fontSize * settings.lineHeight);
  // Fit whole lines so the last line isn't clipped by overflow:hidden.
  const contentHeight = Math.max(linePx, Math.floor(rawContentHeight / linePx) * linePx);
  const theme = themeTokens(settings.themeId);
  const typeCss = typographyCss(settings);

  const measure = document.createElement("div");
  measure.className = "epub-reflow";
  measure.style.cssText = `
    width:${contentWidth}px;
    box-sizing:border-box;
    ${typeCss}
  `;
  measure.innerHTML = sanitizeEpubHtml(html);

  const mediaMaxH = Math.floor(contentHeight * 0.72);
  measure.querySelectorAll("img").forEach((img) => {
    const el = img as HTMLImageElement;
    el.style.maxWidth = "100%";
    el.style.maxHeight = `${mediaMaxH}px`;
    el.style.width = "auto";
    el.style.height = "auto";
    el.style.objectFit = "contain";
    el.style.display = "block";
    el.style.margin = "0.5em auto";
  });

  measure.querySelectorAll("svg").forEach((svg) => {
    const el = svg as SVGElement;
    el.style.maxWidth = "100%";
    el.style.maxHeight = `${mediaMaxH}px`;
    el.style.height = "auto";
    el.style.display = "block";
    el.style.margin = "0.5em auto";
  });

  host.replaceChildren(measure);

  if (measure.scrollWidth - contentWidth > 2) {
    measure.style.overflowX = "hidden";
    measure.style.overflowWrap = "anywhere";
    measure.style.wordBreak = "break-word";
  }

  const coverLike = isCoverLike(measure, contentHeight);
  const pages: HTMLElement[] = [];
  const offsets: number[] = [];
  const textLength = measure.textContent?.length ?? 0;

  if (coverLike) {
    // Edge-to-edge cover — no side gutters; keep safe-area top/bottom only.
    const coverPadTop = Math.max(padTop, Math.round(safeTop + 12));
    const coverPadBottom = Math.max(padBottom, Math.round(safeBottom + 12));
    const page = document.createElement("div");
    page.className = "epub-page epub-page-cover";
    page.style.cssText = `
      width:100%;height:100%;
      padding:${coverPadTop}px 0 ${coverPadBottom}px;
      box-sizing:border-box;overflow:hidden;position:relative;
      display:flex;align-items:center;justify-content:center;
      background:${theme.background};
      ${typeCss}
    `;

    const inner = measure.cloneNode(true) as HTMLDivElement;
    inner.className = "epub-reflow epub-reflow-cover";
    inner.style.cssText = `
      width:100%;max-height:100%;margin:0;padding:0;
      text-align:center;
      display:flex;flex-direction:column;align-items:center;justify-content:center;
      gap:0.75em;
      ${typeCss}
    `;
    inner.querySelectorAll("img, svg").forEach((media) => {
      const el = media as HTMLElement;
      el.style.maxHeight = `${Math.floor(contentHeight * 0.9)}px`;
      el.style.width = "100%";
      el.style.maxWidth = "100%";
      el.style.objectFit = "contain";
      el.style.margin = "0";
    });
    page.appendChild(inner);
    pages.push(page);
    offsets.push(0);
    host.replaceChildren();
    return { pages, offsets };
  }

  const breaks = computePageBreaks(measure, contentHeight);
  const pageCount = Math.max(1, breaks.length - 1);
  const totalHeight = Math.max(1, measure.scrollHeight);

  for (let i = 0; i < pageCount; i++) {
    const startY = breaks[i] ?? 0;
    const page = document.createElement("div");
    page.className = "epub-page";
    page.style.cssText = `
      width:100%;height:100%;
      padding:${padTop}px ${padX}px ${padBottom}px;
      box-sizing:border-box;overflow:hidden;position:relative;
      background:${theme.background};
      ${typeCss}
    `;

    const viewport = document.createElement("div");
    viewport.style.cssText = `
      position:relative;width:100%;height:${contentHeight}px;overflow:hidden;
    `;

    const inner = measure.cloneNode(true) as HTMLDivElement;
    inner.className = "epub-reflow";
    inner.style.position = "relative";
    inner.style.top = `${-startY}px`;
    inner.style.left = "0";
    inner.style.width = "100%";
    inner.style.margin = "0";
    inner.style.padding = "0";

    viewport.appendChild(inner);
    page.appendChild(viewport);
    pages.push(page);
    // Stable-ish position marker for restore after font/theme re-pagination.
    offsets.push(Math.floor((startY / totalHeight) * textLength));
  }

  host.replaceChildren();
  return { pages, offsets };
}

/** Page starts that end on line/box boundaries so text isn't mid-cropped. */
function computePageBreaks(measure: HTMLElement, contentHeight: number): number[] {
  const total = measure.scrollHeight;
  if (total <= contentHeight) return [0, total];

  const rootTop = measure.getBoundingClientRect().top;
  const edges: number[] = [];

  const walker = document.createTreeWalker(measure, NodeFilter.SHOW_TEXT);
  let node: Node | null;
  while ((node = walker.nextNode())) {
    if (!node.textContent?.trim()) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    const rects = range.getClientRects();
    for (let i = 0; i < rects.length; i++) {
      const r = rects[i]!;
      if (r.height < 1) continue;
      edges.push(r.bottom - rootTop);
    }
  }

  measure.querySelectorAll("img, svg, table, pre, blockquote").forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.height < 1) return;
    edges.push(r.bottom - rootTop);
  });

  edges.sort((a, b) => a - b);
  const unique: number[] = [];
  for (const y of edges) {
    const rounded = Math.ceil(y);
    if (unique.length === 0 || rounded > unique[unique.length - 1]! + 0.5) {
      unique.push(rounded);
    }
  }

  const breaks = [0];
  let pageStart = 0;
  let guard = 0;
  while (pageStart < total - 1 && guard++ < 2000) {
    const limit = pageStart + contentHeight;
    if (limit >= total) {
      breaks.push(total);
      break;
    }

    let breakAt = 0;
    for (let i = unique.length - 1; i >= 0; i--) {
      const y = unique[i]!;
      if (y > pageStart + 1 && y <= limit) {
        breakAt = y;
        break;
      }
    }

    if (breakAt <= pageStart) {
      breakAt = Math.min(limit, total);
    }

    breaks.push(breakAt);
    pageStart = breakAt;
  }

  if (breaks[breaks.length - 1]! < total) breaks.push(total);
  return breaks;
}
