export type BookFormat = "epub" | "pdf";

export type ReaderFontFamily = "georgia" | "palatino" | "charter" | "system-sans" | "geist";

export type ReaderThemeId = "original" | "quiet" | "paper" | "bold" | "calm" | "focus";

export interface ReaderThemeTokens {
  id: ReaderThemeId;
  label: string;
  background: string;
  foreground: string;
  stage: string;
  forceBold?: boolean;
}

export const READER_THEMES: ReaderThemeTokens[] = [
  {
    id: "original",
    label: "Original",
    background: "#ffffff",
    foreground: "#1a1a1a",
    stage: "#e8e8e8",
  },
  {
    id: "quiet",
    label: "Quiet",
    background: "#2c2c2e",
    foreground: "#e5e5ea",
    stage: "#1c1c1e",
  },
  {
    id: "paper",
    label: "Paper",
    background: "#e8e6e1",
    foreground: "#1c1c1c",
    stage: "#d4d1c9",
  },
  {
    id: "bold",
    label: "Bold",
    background: "#ffffff",
    foreground: "#000000",
    stage: "#e8e8e8",
    forceBold: true,
  },
  {
    id: "calm",
    label: "Calm",
    background: "#f0e6d3",
    foreground: "#3d2914",
    stage: "#d9cbb5",
  },
  {
    id: "focus",
    label: "Focus",
    background: "#f7f3e9",
    foreground: "#1a1a1a",
    stage: "#e4dfd2",
  },
];

export function themeTokens(id: ReaderThemeId): ReaderThemeTokens {
  return READER_THEMES.find((t) => t.id === id) ?? READER_THEMES[2]!;
}

export interface ReaderSettings {
  fontFamily: ReaderFontFamily;
  /** Pixel size, typically 14–24 */
  fontSize: number;
  lineHeight: number;
  themeId: ReaderThemeId;
  boldText: boolean;
  /** Letter spacing in em, typically −0.05…0.15 */
  letterSpacing: number;
  /** Word spacing in em, typically 0…0.5 */
  wordSpacing: number;
}

export const DEFAULT_READER_SETTINGS: ReaderSettings = {
  fontFamily: "georgia",
  fontSize: 18,
  lineHeight: 1.6,
  themeId: "paper",
  boldText: false,
  letterSpacing: 0,
  wordSpacing: 0,
};

export const READER_FONT_OPTIONS: {
  id: ReaderFontFamily;
  label: string;
  css: string;
}[] = [
  {
    id: "georgia",
    label: "Georgia",
    css: 'Georgia, "Times New Roman", serif',
  },
  {
    id: "palatino",
    label: "Palatino",
    css: 'Palatino, "Palatino Linotype", "Book Antiqua", serif',
  },
  {
    id: "charter",
    label: "Charter",
    css: 'Charter, "Bitstream Charter", "Sitka Text", Cambria, serif',
  },
  {
    id: "system-sans",
    label: "System Sans",
    css: 'system-ui, -apple-system, "Segoe UI", sans-serif',
  },
  {
    id: "geist",
    label: "Geist",
    css: '"Geist Variable", Geist, system-ui, sans-serif',
  },
];

export function fontFamilyCss(family: ReaderFontFamily): string {
  return READER_FONT_OPTIONS.find((o) => o.id === family)?.css ?? READER_FONT_OPTIONS[0]!.css;
}

export interface BookProgress {
  pageIndex: number;
  /** EPUB: spine chapter index */
  chapterIndex?: number;
  /** EPUB: character offset within chapter when re-paginating */
  chapterOffset?: number;
  updatedAt: string;
}

export interface BookMeta {
  id: string;
  title: string;
  author: string;
  format: BookFormat;
  /** Relative path under appDataDir/books/{id}/ */
  fileName: string;
  coverPath?: string;
  pageCount?: number;
  addedAt: string;
  lastOpenedAt?: string;
  progress?: BookProgress;
}

export interface TocItem {
  id: string;
  label: string;
  href: string;
  pageIndex?: number;
  children?: TocItem[];
}

export interface PageSource {
  readonly pageCount: number;
  readonly toc?: TocItem[];
  /** Ensure pages around `centerIndex` are ready for display. */
  prepare(centerIndex: number): Promise<void>;
  /** Get a DOM node (or clone) for the given page. */
  getPageElement(index: number): HTMLElement;
  /** Map a logical reading position for persistence. */
  getProgress(pageIndex: number): BookProgress;
  /** Jump helpers for EPUB chapter navigation. */
  pageIndexForToc?(href: string): number | undefined;
  /** Re-paginate when the page box size changes. Returns new page index to restore. */
  resize?(width: number, height: number, restore?: BookProgress): Promise<number>;
  destroy(): void;
}
