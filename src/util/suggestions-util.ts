import { Language } from "../types/Language";

type Config = {
  numOptions?: number;
  showCurrentWordAsLastSuggestion?: boolean;
  lang?: Language;
  signal?: AbortSignal;
  onCacheHit?: () => void;
  onError?: (error: unknown) => void;
};

const cache = new Map<string, { suggestions: string[]; expiresAt: number }>();

const ORIGIN = "https://inputtools.google.com";
// Dedicated Go Input Tools engine for Manipuri and Santali.
const GOTRANS_ORIGIN = "https://cm-translit.srujanee.in";
let warmed = false;

// These languages share a script with a Google-supported engine, so their
// suggestions come from that engine rather than native vocabulary.
const ENGINE_FALLBACK: Partial<Record<Language, Language>> = {
  brx: "hi",
  doi: "hi",
  kok: "hi",
  mai: "hi",
  ks: "ur",
  sd: "ur",
};
const GOTRANS_LANGUAGES = new Set<Language>(["mni", "sat"]);

// The first lookup pays for DNS and TLS. Opening the connection when the
// component mounts moves that cost out of the first keystroke.
export const warmUpTransliteration = () => {
  if (warmed || typeof document === "undefined") return;
  warmed = true;
  const link = document.createElement("link");
  link.rel = "preconnect";
  link.href = ORIGIN;
  link.crossOrigin = "anonymous";
  document.head.appendChild(link);
};

export const getTransliterateSuggestions = async (
  word: string,
  {
    numOptions = 6,
    showCurrentWordAsLastSuggestion = true,
    lang = "hi",
    signal,
    onCacheHit,
    onError,
  }: Config = {},
): Promise<string[]> => {
  if (signal?.aborted) return [];
  const key = JSON.stringify([word, lang, numOptions]);
  const found = cache.get(key);
  const withCurrentWord = (suggestions: string[]) =>
    showCurrentWordAsLastSuggestion ? [...suggestions, word] : [...suggestions];

  if (found && found.expiresAt > Date.now()) {
    cache.delete(key);
    cache.set(key, found);
    onCacheHit?.();
    return withCurrentWord(found.suggestions);
  }
  cache.delete(key);

  const origin = GOTRANS_LANGUAGES.has(lang) ? GOTRANS_ORIGIN : ORIGIN;
  const engine = GOTRANS_LANGUAGES.has(lang) ? lang : ENGINE_FALLBACK[lang] ?? lang;
  const url = `${origin}/request?text=${encodeURIComponent(word)}&itc=${engine}-t-i0-und&num=${numOptions}&cp=0&cs=1&ie=utf-8&oe=utf-8&app=demopage`;
  try {
    const res = await fetch(url, { signal });
    if (!res.ok)
      throw new Error(`Google Input Tools responded with ${res.status}`);
    const data = await res.json();
    if (signal?.aborted) return [];
    const suggestions: unknown = data?.[1]?.[0]?.[1];
    if (
      data?.[0] === "SUCCESS" &&
      Array.isArray(suggestions) &&
      suggestions.every((suggestion) => typeof suggestion === "string")
    ) {
      if (suggestions.length > 0) {
        cache.set(key, {
          suggestions: [...suggestions],
          expiresAt: Date.now() + 5 * 60_000,
        });
        if (cache.size > 100) cache.delete(cache.keys().next().value!);
      }
      return withCurrentWord(suggestions);
    }
    return showCurrentWordAsLastSuggestion ? [word] : [];
  } catch (error) {
    if (!signal?.aborted && onError) onError(error);
    else if (!signal?.aborted)
      console.error("There was an error with transliteration", error);
    return [];
  }
};
