@AGENTS.md

# Ohjeet tämän sovelluksen muuttamiseen

## Sääntö: tiedostojen tuoreus tarkistetaan aina

GitHub Pages antaa selaimen käyttää tiedostoja 10 minuuttia kysymättä. Ilman suojausta uusi sivu voi
saada rinnalleen vanhan tyylin tai koodin, ja näkymä rikkoutuu (kävi 18.12.2026).

- `src/version.ts` lisää julkaisussa jokaiseen tyyli- ja kooditiedoston osoitteeseen version (`?v=…`).
- `public/sw.js` hakee tiedostot ohi selaimen välimuistin. Uusi tiedosto lisätään sen listaan `SHELL`,
  ja `CACHE`-nimen numeroa nostetaan, kun `public/`-kansio muuttuu.
- Versioitu tiedosto (`?v=…`) annetaan heti puhelimen muistista ja tarkistetaan taustalla. Sivu ja `status.json` haetaan
  ensin verkosta.
- `tests/version.test.ts` estää julkaisun, jos sääntö rikkoutuu. Testiä ei poisteta eikä ohiteta.
- Uusi painike tai rivi on `index.html`-tiedostossa `hidden`, ja koodi tuo sen näkyviin.

## Muutokset

- Haara, pull request ja squash-yhdistäminen. `npm test` ja `npm run check` ensin.
- Tarkista ulkoasu leveyksillä 320 ja 390 px, vaaleana ja tummana, sekä tietokoneen selaimessa.
