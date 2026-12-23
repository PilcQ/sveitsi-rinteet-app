import { readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { versionAssets } from "../src/version";

const files = Object.fromEntries(
  readdirSync("public").filter((f) => /\.(html|js|css)$/.test(f)).map((f) => [f, readFileSync(`public/${f}`, "utf8")]),
);

test("sivu, koodi ja service worker viittaavat samaan versioon", () => {
  const out = versionAssets(files);
  const v = out["index.html"]!.match(/style\.css\?v=([0-9a-f]{8})"/)![1];
  expect(out["index.html"]).toContain(`src="app.js?v=${v}"`);
  for (const name of ["icons", "state", "bus", "share", "users", "push"]) expect(out["app.js"]).toContain(`from "./${name}.js?v=${v}"`);
  expect(out["app.js"]).toContain(`import("./sveitsi-rinteet-card.js?v=${v}")`);
  expect(out["share.js"]).toContain(`from "./state.js?v=${v}"`);
  for (const name of ["style.css", "app.js", "share.js", "sveitsi-rinteet-card.js"]) expect(out["sw.js"]).toContain(`"${name}?v=${v}"`);
  expect(out["app.js"]).toContain('register("sw.js")');
});

test("versio vaihtuu, kun jokin tiedosto muuttuu", () => {
  const changed = versionAssets({ ...files, "style.css": `${files["style.css"]}\n/* uusi */` });
  expect(changed["index.html"]).not.toBe(versionAssets(files)["index.html"]);
  expect(versionAssets(files)).toEqual(versionAssets(files));
});

test("SÄÄNTÖ: tiedostojen tuoreus tarkistetaan aina", () => {
  const out = versionAssets(files);
  // Yksikään viittaus tyyliin tai koodiin ei saa jäädä ilman versiota (poikkeus: sw.js itse).
  for (const [name, text] of Object.entries(out)) {
    const refs = [...text.matchAll(/(?:href|src)="([^"]+\.(?:js|css)[^"]*)"|(?:from |import\()"([^"]+\.js[^"]*)"/g)].map((m) => m[1] ?? m[2]);
    for (const ref of refs) expect(ref, `${name}: ${ref}`).toMatch(/\?v=[0-9a-f]{8}$/);
  }
  // Jokainen julkaistava tiedosto on myös ilman verkkoa käytettävien listalla.
  for (const name of Object.keys(files).filter((f) => /\.(js|css)$/.test(f) && f !== "sw.js")) expect(files["sw.js"]).toContain(`"${name}"`);
  // Service worker ei luota selaimen omaan välimuistiin.
  expect(files["sw.js"]).toContain('cache: "no-cache"');
  expect(files["sw.js"]).toContain('cache: "reload"');
});
