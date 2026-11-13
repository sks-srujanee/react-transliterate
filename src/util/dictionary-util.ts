import { Language } from "../types/Language";

/** `{ [lang]: { [word]: corrections } }`; the first correction is preferred. */
export type DictionaryData = Record<string, Record<string, string[]>>;

export interface DictionaryConfig {
  /** URL of a JSON file with the dictionary, fetched once at runtime. */
  url?: string;
  /** An already loaded dictionary object. */
  data?: DictionaryData;
  /** Custom loader, e.g. `() => import("./dictionary.json")`. */
  load?: () => Promise<DictionaryData | { default: DictionaryData }>;
}

export type DictionaryIndex = Map<string, Map<string, string[]>>;

const normalize = (word: string) => word.trim().toLowerCase();

const built = new WeakMap<object, DictionaryIndex>();
const fetched = new Map<string, Promise<DictionaryIndex>>();

const isStringList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

export const buildDictionary = (data: DictionaryData): DictionaryIndex => {
  const cached = built.get(data);
  if (cached) return cached;
  const index: DictionaryIndex = new Map();
  for (const [lang, words] of Object.entries(data ?? {})) {
    const entries = new Map<string, string[]>();
    for (const [word, corrections] of Object.entries(words ?? {})) {
      if (isStringList(corrections) && corrections.length > 0) {
        entries.set(normalize(word), corrections);
      }
    }
    index.set(lang, entries);
  }
  built.set(data, index);
  return index;
};

const unwrap = (
  loaded: DictionaryData | { default: DictionaryData },
): DictionaryData =>
  "default" in loaded && !Array.isArray(loaded.default)
    ? (loaded.default as DictionaryData)
    : (loaded as DictionaryData);

/** Loads and indexes a dictionary. The result is shared between instances. */
export const loadDictionary = (
  config: DictionaryConfig,
): Promise<DictionaryIndex> => {
  if (config.data) return Promise.resolve(buildDictionary(config.data));
  if (config.load) {
    return config.load().then((loaded) => buildDictionary(unwrap(loaded)));
  }
  const { url } = config;
  if (!url) return Promise.resolve(new Map());
  let promise = fetched.get(url);
  if (!promise) {
    promise = fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`Dictionary responded with ${res.status}`);
        return res.json();
      })
      .then(buildDictionary);
    // a failed load can be retried by the next mount
    promise.catch(() => fetched.delete(url));
    fetched.set(url, promise);
  }
  return promise;
};

export const lookupDictionary = (
  index: DictionaryIndex | null,
  word: string,
  lang: Language,
): string[] => index?.get(lang)?.get(normalize(word)) ?? [];

/**
 * Puts the dictionary words first and removes duplicates. The typed word is
 * kept last, and the list never grows past `limit`.
 */
export const mergeDictionarySuggestions = (
  hits: string[],
  suggestions: string[],
  { limit, keepLast }: { limit: number; keepLast?: string },
): string[] => {
  if (hits.length === 0) return suggestions;
  const seen = new Set<string>();
  const merged: string[] = [];
  for (const item of [...hits, ...suggestions]) {
    if (item === keepLast || seen.has(item)) continue;
    seen.add(item);
    merged.push(item);
  }
  if (keepLast === undefined) return merged.slice(0, limit);
  return [...merged.slice(0, Math.max(0, limit - 1)), keepLast];
};
