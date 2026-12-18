/**
 * Lisää tyylien ja koodin osoitteisiin julkaisun tunnisteen (style.css?v=ab12cd34).
 * GitHub Pages sallii selaimen käyttää tiedostoa 10 minuuttia kysymättä: ilman tunnistetta
 * uusi index.html voisi saada rinnalleen vanhan tyylin tai koodin.
 */
import { createHash } from "node:crypto";

const ASSET = /(["'])((?:\.\/)?[\w-]+\.(?:js|css))\1/g;

export function versionAssets(files: Record<string, string>): Record<string, string> {
  const hash = createHash("sha256");
  for (const name of Object.keys(files).sort()) hash.update(name).update(files[name]!);
  const v = hash.digest("hex").slice(0, 8);
  // Service workerin oma osoite pysyy samana, jotta selain löytää sen päivitykset.
  return Object.fromEntries(
    Object.entries(files).map(([name, text]) => [
      name,
      text.replace(ASSET, (all, quote, url) => (url.replace("./", "") in files && url !== "sw.js" ? `${quote}${url}?v=${v}${quote}` : all)),
    ]),
  );
}
