// @vitest-environment happy-dom
//
// [pred-1] (diagnosis of 20-dic-2026) «Predecir con el modelo» MOUNTED, with
// the clock under control. The model sleeps on Render's free plan and takes
// ~50 s to wake; the browser now waits up to PREDICT_TIMEOUT_MS (~65 s). A wait
// that long with only «Calculando…» looks hung, so after a few seconds the
// panel says what is happening. Not from the first instant: a warm answer
// comes in a few seconds and would flash it for nothing.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  FightPredictionProvider,
  ModelPanel,
  PREDICT_WAKING_AFTER_MS,
  PREDICT_WAKING_NOTE,
} from "@/components/market-model-comparison";
import { marketFavorite } from "@/lib/odds";

const market = marketFavorite(1.608, 2.357)!;
const ids = { fightId: 21245, redFighterId: 7090, blueFighterId: 6914 };

let answer: ((r: Response) => void) | null = null;

beforeEach(() => {
  vi.useFakeTimers();
  answer = null;
  vi.stubGlobal("fetch", ((_url: string, init?: RequestInit) =>
    new Promise<Response>((resolve, reject) => {
      answer = resolve;
      init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
    })) as typeof fetch);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function mount() {
  render(
    <FightPredictionProvider {...ids}>
      <ModelPanel redName="Israel Adesanya" blueName="Shara Magomedov" market={market} />
    </FightPredictionProvider>,
  );
}

describe("ModelPanel while the model wakes up", () => {
  // Codex (21-dic): the tests below count from the constant itself, so pin it:
  // a few seconds, not a flash on every click nor most of the minute.
  it("the note waits a few seconds (2-10 s) before it shows", () => {
    expect(PREDICT_WAKING_AFTER_MS).toBeGreaterThanOrEqual(2_000);
    expect(PREDICT_WAKING_AFTER_MS).toBeLessThanOrEqual(10_000);
  });

  it("says «Despertando el modelo… hasta un minuto» only after a few seconds of «Calculando…»", async () => {
    mount();
    fireEvent.click(screen.getByRole("button", { name: "Predecir con el modelo" }));
    expect(screen.getByRole("button", { name: "Calculando…" })).toBeTruthy();
    expect(screen.queryByText(PREDICT_WAKING_NOTE)).toBeNull();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(PREDICT_WAKING_AFTER_MS - 1);
    });
    expect(screen.queryByText(PREDICT_WAKING_NOTE)).toBeNull();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    const note = screen.getByText(PREDICT_WAKING_NOTE);
    expect(note.closest("[role=status]")).not.toBeNull();
    expect(PREDICT_WAKING_NOTE).toBe("Despertando el modelo… la primera vez puede tardar hasta un minuto.");
  });

  it("the note goes when the answer arrives (here, the service down: only «no disponible» stays)", async () => {
    mount();
    fireEvent.click(screen.getByRole("button", { name: "Predecir con el modelo" }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(PREDICT_WAKING_AFTER_MS + 10_000);
    });
    expect(screen.getByText(PREDICT_WAKING_NOTE)).toBeTruthy();

    await act(async () => {
      answer!(new Response(JSON.stringify({ error: "x" }), { status: 503 }));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(screen.queryByText(PREDICT_WAKING_NOTE)).toBeNull();
    expect(screen.getByText("Modelo no disponible por ahora.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeTruthy();
    // One status at a time: the e2e reads «the» role=status (pelea.spec.ts).
    expect(screen.getAllByRole("status")).toHaveLength(1);
  });

  it("a second press starts the count again (no note left over from the first wait)", async () => {
    mount();
    fireEvent.click(screen.getByRole("button", { name: "Predecir con el modelo" }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(PREDICT_WAKING_AFTER_MS + 1_000);
      answer!(new Response(JSON.stringify({ error: "x" }), { status: 503 }));
      await vi.advanceTimersByTimeAsync(0);
    });
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(screen.getByRole("button", { name: "Calculando…" })).toBeTruthy();
    expect(screen.queryByText(PREDICT_WAKING_NOTE)).toBeNull();
  });
});
