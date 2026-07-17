import { LazyStore } from "@tauri-apps/plugin-store";
import type { BookMeta, BookProgress, ReaderSettings, ReaderThemeId } from "./types";
import { DEFAULT_READER_SETTINGS, READER_THEMES } from "./types";

const STORE_FILE = "library.json";
const BOOKS_KEY = "books";
const SETTINGS_KEY = "settings";

const THEME_IDS = new Set(READER_THEMES.map((t) => t.id));

let storePromise: Promise<LazyStore> | null = null;

function getStore() {
  if (!storePromise) {
    storePromise = Promise.resolve(new LazyStore(STORE_FILE));
  }
  return storePromise;
}

export async function listBooks(): Promise<BookMeta[]> {
  const store = await getStore();
  const books = (await store.get<BookMeta[]>(BOOKS_KEY)) ?? [];
  return [...books].sort((a, b) => {
    const aTime = a.lastOpenedAt ?? a.addedAt;
    const bTime = b.lastOpenedAt ?? b.addedAt;
    return bTime.localeCompare(aTime);
  });
}

export async function getBook(id: string): Promise<BookMeta | undefined> {
  const books = await listBooks();
  return books.find((b) => b.id === id);
}

export async function upsertBook(book: BookMeta): Promise<void> {
  const store = await getStore();
  const books = (await store.get<BookMeta[]>(BOOKS_KEY)) ?? [];
  const idx = books.findIndex((b) => b.id === book.id);
  if (idx >= 0) books[idx] = book;
  else books.push(book);
  await store.set(BOOKS_KEY, books);
  await store.save();
}

export async function removeBook(id: string): Promise<void> {
  const store = await getStore();
  const books = (await store.get<BookMeta[]>(BOOKS_KEY)) ?? [];
  await store.set(
    BOOKS_KEY,
    books.filter((b) => b.id !== id),
  );
  await store.save();
}

export async function updateProgress(id: string, progress: BookProgress): Promise<void> {
  const book = await getBook(id);
  if (!book) return;
  await upsertBook({
    ...book,
    progress,
    lastOpenedAt: new Date().toISOString(),
  });
}

export async function touchOpened(id: string): Promise<void> {
  const book = await getBook(id);
  if (!book) return;
  await upsertBook({
    ...book,
    lastOpenedAt: new Date().toISOString(),
  });
}

function normalizeSettings(saved?: Partial<ReaderSettings> | null): ReaderSettings {
  const themeId = (
    saved?.themeId && THEME_IDS.has(saved.themeId) ? saved.themeId : DEFAULT_READER_SETTINGS.themeId
  ) as ReaderThemeId;

  return {
    ...DEFAULT_READER_SETTINGS,
    ...saved,
    themeId,
    fontFamily: saved?.fontFamily ?? DEFAULT_READER_SETTINGS.fontFamily,
    boldText: Boolean(saved?.boldText),
    fontSize: clamp(saved?.fontSize ?? DEFAULT_READER_SETTINGS.fontSize, 14, 24),
    lineHeight: clamp(saved?.lineHeight ?? DEFAULT_READER_SETTINGS.lineHeight, 1.4, 1.9),
    letterSpacing: clamp(
      saved?.letterSpacing ?? DEFAULT_READER_SETTINGS.letterSpacing,
      -0.05,
      0.15,
    ),
    wordSpacing: clamp(saved?.wordSpacing ?? DEFAULT_READER_SETTINGS.wordSpacing, 0, 0.5),
  };
}

export async function getReaderSettings(): Promise<ReaderSettings> {
  const store = await getStore();
  const saved = await store.get<Partial<ReaderSettings>>(SETTINGS_KEY);
  return normalizeSettings(saved);
}

export async function saveReaderSettings(settings: ReaderSettings): Promise<void> {
  const store = await getStore();
  await store.set(SETTINGS_KEY, normalizeSettings(settings));
  await store.save();
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}
