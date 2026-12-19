"use client";

import { createContext, useContext } from "react";
import type { AppSettings, TrackDTO } from "@/lib/types";

export interface Actions {
  settings: AppSettings | null;
  rate: (t: TrackDTO, n: number) => void;
  defect: (t: TrackDTO, reason: string) => void;
  unreview: (t: TrackDTO) => void;
  regenerate: (t: TrackDTO, clean: boolean) => void;
  remove: (t: TrackDTO) => void;
  reveal: (t: TrackDTO) => void;
  openDetail: (t: TrackDTO) => void;
}

const noop = () => undefined;

export const ActionsCtx = createContext<Actions>({
  settings: null,
  rate: noop,
  defect: noop,
  unreview: noop,
  regenerate: noop,
  remove: noop,
  reveal: noop,
  openDetail: noop,
});

export const useActions = () => useContext(ActionsCtx);

export function shellQuote(s: string): string {
  return `"${s.replace(/(["\\$`])/g, "\\$1")}"`;
}

/** Готовая команда fmusic для воспроизведения генерации этого трека вручную. */
export function cliCommand(t: TrackDTO, s: AppSettings | null): string {
  const cmd = s?.fmusicCommand || "fmusic";
  const parts = [cmd, "--json", ...(s?.profile ? ["--profile", s.profile] : []), "generate", shellQuote(t.prompt)];
  if (!t.vocal) parts.push("--instrumental");
  if (s?.direct !== false) parts.push("--direct", "-n", "1", "--title", shellQuote(t.title));
  if (s?.model) parts.push("--model", shellQuote(s.model));
  parts.push("--format", s?.format ?? "wav", "-o", ".");
  return parts.join(" ");
}
