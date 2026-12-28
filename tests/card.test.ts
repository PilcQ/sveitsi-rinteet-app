import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { expect, test } from "vitest";

type DayRow = (name: string, label: string, st: unknown, status: unknown, l: string, t: unknown) => string;

/** Kortti ladataan ilman selainta: vain ne selaimen osat, joita se tarvitsee latautuessaan. */
function loadCard(): { prototype: { _dayRow: DayRow } } {
  let card: unknown;
  const window: Record<string, unknown> = {
    console: { info() {}, log() {} },
    HTMLElement: class {},
    document: { querySelector: () => null },
    customElements: { get: () => undefined, define: (_name: string, cls: unknown) => { card = cls; } },
  };
  window.window = window;
  runInNewContext(readFileSync("public/sveitsi-rinteet-card.js", "utf8"), window);
  return card as ReturnType<typeof loadCard>;
}

test("kortti näyttää tiedotteen linkin vain https-osoitteeseen", () => {
  const row = (link: string | null) => loadCard().prototype._dayRow(
    "today", "Tänään",
    { entity_id: "sensor.x", state: "Suljettu", attributes: { open: false, date: "2026-12-24", note: "Jouluaatto", link } },
    { kind: "closed", pill: "Suljettu", sub: "" }, "fi", { news: "Tiedote" },
  );
  expect(row("https://sveitsinhiihtokeskus.fi/x/")).toContain('<a href="https://sveitsinhiihtokeskus.fi/x/"');
  for (const link of ["javascript:alert(1)", " javascript:alert(1)//https://", "http://sveitsinhiihtokeskus.fi/x/", "data:text/html,x", null]) {
    expect(row(link)).toContain("Jouluaatto");
    expect(row(link)).not.toContain("<a ");
  }
});
