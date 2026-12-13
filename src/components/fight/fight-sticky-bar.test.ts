import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// The centre is drawn after mount («now» is null on the server): the first
// useState is `on`, the second `now`.
const state = vi.hoisted(() => ({ calls: 0 }));
vi.mock("react", async (original) => {
  const react = await original<typeof import("react")>();
  return {
    ...react,
    useState: (initial: unknown) => {
      state.calls += 1;
      return state.calls <= 2 ? [state.calls === 1 ? true : 0, () => {}] : react.useState(initial);
    },
  };
});

import { FightStickyBar } from "@/components/fight/fight-sticky-bar";

const corner = (name: string, lost: boolean) => ({ name, headshotUrl: null, lost, label: { name, note: null } });

function centre(winner: "red" | "blue" | null, method = "U-DEC"): string {
  const out = renderToStaticMarkup(
    createElement(FightStickyBar, {
      red: corner("Nurmagomedov", winner === "blue"),
      blue: corner("Dvalishvili", winner === "red"),
      winner,
      center: {
        state: "finished",
        winnerName: winner === "red" ? "Umar Nurmagomedov" : winner === "blue" ? "Merab Dvalishvili" : null,
        method, endRound: 5, endTime: "5:00", start: null, eventDate: null,
      },
    }),
  );
  return /<div class="mini__c">(.*?)<\/div>/.exec(out)![1];
}

describe("FightStickyBar: the plate of a finished fight [n-22]", () => {
  beforeEach(() => {
    state.calls = 0;
  });

  it("«Gana» with the surname apart (hidden on the phone) and the arrow on the winner's side", () => {
    expect(centre("blue")).toContain(
      '<span class="plate plate--blue"><span>Gana<span class="mini__w"> Dvalishvili</span></span><i class="mini__pt"></i></span>',
    );
    state.calls = 0;
    expect(centre("red")).toContain(
      '<span class="plate plate--tally"><i class="mini__pt mini__pt--r"></i><span>Gana<span class="mini__w"> Nurmagomedov</span></span></span>',
    );
  });

  it("a draw has no arrow", () => {
    const out = centre(null, "M-DEC");
    expect(out).toContain('<span class="plate plate--dim">Empate</span>');
    expect(out).not.toContain("mini__pt");
  });
});
