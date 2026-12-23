// Poimii kortin käyttämät kuvakkeet @mdi/js-paketista (Apache 2.0) tiedostoon public/icons.js.
import { readFileSync, writeFileSync } from "node:fs";
import * as mdi from "@mdi/js";

const card = readFileSync("public/sveitsi-rinteet-card.js", "utf8");
const names = [...new Set([...card.match(/mdi:[a-z0-9-]+/g), "mdi:bell-outline", "mdi:bus", "mdi:bullhorn-outline", "mdi:chevron-right", "mdi:share-variant"])].sort(); // viimeiset ovat sovelluksen omilla riveillä
const entries = names.map((name) => {
  const key = name.replace(/[:-]([a-z0-9])/g, (_, c) => c.toUpperCase());
  if (!mdi[key]) throw new Error(`Kuvaketta ${name} ei löydy`);
  return `  ${JSON.stringify(name)}: ${JSON.stringify(mdi[key])},`;
});
writeFileSync(
  "public/icons.js",
  `// Luotu komennolla "npm run icons". Material Design Icons, Apache License 2.0.\nexport const ICONS = {\n${entries.join("\n")}\n};\n`,
);
console.log(`${names.length} kuvaketta`);
