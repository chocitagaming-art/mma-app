import { describe, expect, it } from "vitest";

import { robotsTxt } from "@/lib/robots";

import * as route from "./route";

// The handler only serves lib/robots.ts's text. What it must not lose: plain
// text in UTF-8 (the comment has accents) and a static build, as robots.ts was
// (a robots.txt does not change per request).
describe("GET /robots.txt", () => {
  it("serves robotsTxt() as UTF-8 plain text", async () => {
    const res = route.GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    expect(await res.text()).toBe(robotsTxt());
  });

  it("is built once, not rendered per request", () => {
    expect(route.dynamic).toBe("force-static");
  });
});
