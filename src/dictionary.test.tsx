import * as React from "react";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ReactTransliterate, ReactTransliterateProps } from "./index";
import {
  buildDictionary,
  lookupDictionary,
  mergeDictionarySuggestions,
} from "./util/dictionary-util";

vi.mock("./util/touch-util", () => ({ isTouchEnabled: () => false }));
vi.mock("textarea-caret", () => ({
  default: () => ({ left: 0, top: 0, height: 20 }),
}));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

const data = { bn: { thank: ["থেংক"], Thanks: ["থেংকস", "ধন্যবাদ"] } };

const Editor = (props: Partial<ReactTransliterateProps>) => {
  const [value, setValue] = React.useState("");
  return (
    <ReactTransliterate
      lang="bn"
      {...props}
      value={value}
      onChangeText={setValue}
    />
  );
};
const type = (value: string) =>
  fireEvent.change(screen.getByTestId("rt-input-component"), {
    target: { value, selectionStart: value.length, selectionEnd: value.length },
  });
const labels = () =>
  screen.getAllByRole("option").map((option) => option.textContent);

it("looks words up case-insensitively per language", () => {
  const index = buildDictionary(data);
  expect(lookupDictionary(index, "THANK", "bn")).toEqual(["থেংক"]);
  expect(lookupDictionary(index, "thanks", "bn")).toEqual(["থেংকস", "ধন্যবাদ"]);
  expect(lookupDictionary(index, "thank", "hi")).toEqual([]);
  expect(lookupDictionary(null, "thank", "bn")).toEqual([]);
});

it("puts corrections first, removes duplicates and keeps the typed word last", () => {
  expect(
    mergeDictionarySuggestions(["a", "b"], ["x", "a", "y", "thank"], {
      limit: 4,
      keepLast: "thank",
    }),
  ).toEqual(["a", "b", "x", "thank"]);
  expect(mergeDictionarySuggestions([], ["x"], { limit: 4 })).toEqual(["x"]);
});

it("shows dictionary words first, before the fetched suggestions", async () => {
  const fetchSuggestions = vi.fn().mockResolvedValue(["খানক", "থানক"]);
  render(<Editor dictionary={{ data }} fetchSuggestions={fetchSuggestions} />);
  type("thank");
  await waitFor(() => expect(labels()[0]).toBe("থেংক"));
  await waitFor(() =>
    expect(labels()).toEqual(["থেংক", "খানক", "থানক", "thank"]),
  );
});

it("shows corrections immediately, without waiting for the request", async () => {
  let resolve!: (value: string[]) => void;
  const fetchSuggestions = vi.fn(
    () => new Promise<string[]>((done) => (resolve = done)),
  );
  render(
    <Editor
      dictionary={{ data }}
      debounceMs={500}
      fetchSuggestions={fetchSuggestions}
    />,
  );
  type("thank");
  await waitFor(() => expect(labels()).toEqual(["থেংক", "thank"]));
  expect(fetchSuggestions).not.toHaveBeenCalled();
  await waitFor(() => expect(fetchSuggestions).toHaveBeenCalled());
  await act(async () => resolve(["খানক"]));
  await waitFor(() => expect(labels()).toEqual(["থেংক", "খানক", "thank"]));
});

it("keeps the corrections when the request fails", async () => {
  const onSuggestionsError = vi.fn();
  render(
    <Editor
      dictionary={{ data }}
      onSuggestionsError={onSuggestionsError}
      fetchSuggestions={() => Promise.reject(new Error("offline"))}
    />,
  );
  type("thank");
  await waitFor(() => expect(onSuggestionsError).toHaveBeenCalled());
  expect(labels()).toEqual(["থেংক", "thank"]);
});

it("loads the dictionary once from a url and shares it", async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValue({ ok: true, json: async () => data });
  vi.stubGlobal("fetch", fetchMock);
  const url = "/dictionary-shared.json";
  render(
    <>
      <Editor dictionary={{ url }} fetchSuggestions={async () => ["খানক"]} />
      <Editor dictionary={{ url }} fetchSuggestions={async () => ["খানক"]} />
    </>,
  );
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
  fireEvent.change(screen.getAllByTestId("rt-input-component")[0], {
    target: { value: "thank", selectionStart: 5, selectionEnd: 5 },
  });
  await waitFor(() => expect(labels()[0]).toBe("থেংক"));
});

it("supports a custom loader returning a module", async () => {
  render(
    <Editor
      dictionary={{ load: async () => ({ default: data }) }}
      fetchSuggestions={async () => ["খানক"]}
    />,
  );
  await act(async () => {});
  type("thank");
  await waitFor(() => expect(labels()[0]).toBe("থেংক"));
});

it("falls back to the fetched suggestions when the dictionary fails to load", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("missing")));
  render(
    <Editor
      dictionary={{ url: "/missing.json" }}
      fetchSuggestions={async () => ["খানক"]}
    />,
  );
  await waitFor(() => expect(warn).toHaveBeenCalled());
  type("thank");
  await waitFor(() => expect(labels()).toEqual(["খানক", "thank"]));
});

it("adds corrections for a word that is being looked up when the file finishes loading", async () => {
  let resolve!: (value: Response) => void;
  vi.stubGlobal(
    "fetch",
    vi.fn(() => new Promise<Response>((done) => (resolve = done))),
  );
  render(
    <Editor
      dictionary={{ url: "/late.json" }}
      fetchSuggestions={async () => ["খানক"]}
    />,
  );
  const input = screen.getByTestId("rt-input-component");
  input.focus();
  type("thank");
  await waitFor(() => expect(labels()).toEqual(["খানক", "thank"]));
  await act(async () =>
    resolve({ ok: true, json: async () => data } as unknown as Response),
  );
  await waitFor(() => expect(labels()[0]).toBe("থেংক"));
});
