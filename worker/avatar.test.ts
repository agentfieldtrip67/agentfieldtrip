import { describe, expect, it } from "vitest";
import { avatarSVG } from "../src/lib/avatar";

describe("avatarSVG", () => {
  it("es determinista: misma semilla, mismo SVG", () => {
    expect(avatarSVG("0123456789abcdef")).toBe(avatarSVG("0123456789abcdef"));
  });
  it("semillas distintas dan dibujos distintos", () => {
    const set = new Set(Array.from({ length: 200 }, (_, i) => avatarSVG("semilla-" + i)));
    expect(set.size).toBe(200);
  });
  it("es un SVG sin texto del visitante", () => {
    const s = avatarSVG("abc");
    expect(s.startsWith("<svg")).toBe(true);
    expect(s).not.toContain("abc");
  });
});
