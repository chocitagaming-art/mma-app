// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import { EventBoutDisclosure } from "./event-bout-disclosure";

// [n-27] (Codex, 14-dic) The live row's fold only exists while the fights are on,
// and the e2e inject its SAVED HTML, which no handler moves. This mounts it. The
// key itself is the browser's: what makes it work is being a real <button>, and
// the finished row presses one in e2e/interfaz.spec.ts.

afterEach(cleanup);

it("the live row's button opens and closes the comparison, and says so", () => {
  render(<EventBoutDisclosure row={<a href="/fights/1">A vs. B</a>} panel={<table><caption>Comparativa física</caption></table>} />);
  const button = screen.getByRole("button", { name: "Ver comparativa física" });
  const panel = document.getElementById(button.getAttribute("aria-controls")!)!;
  const state = () => [button.getAttribute("aria-expanded"), screen.queryByRole("table") !== null, panel.className.includes("grid-rows-[1fr]")];

  button.focus();
  expect(document.activeElement).toBe(button);
  expect(button.tagName).toBe("BUTTON");
  expect(state()).toEqual(["false", false, false]);
  fireEvent.click(button);
  expect(state()).toEqual(["true", true, true]);
  fireEvent.click(button);
  expect(state()).toEqual(["false", false, false]);
});
