# Sveitsin rinteet – puhelinsovellus

[![Tests](https://github.com/PilcQ/sveitsi-rinteet-app/actions/workflows/tests.yml/badge.svg)](https://github.com/PilcQ/sveitsi-rinteet-app/actions/workflows/tests.yml)
[![Buy Me a Coffee](https://img.shields.io/badge/Buy%20Me%20a%20Coffee-pilcq-FFDD00?logo=buymeacoffee&logoColor=black)](https://buymeacoffee.com/pilcq)

Hyvinkään Sveitsin avoimet hissit ja rinteet, aukioloajat ja sää puhelimessa. Toimii iPhonessa ja
Androidissa ilman sovelluskauppaa: avaa osoite ja lisää se aloitusnäytölle.

> Epävirallinen sovellus. Sveitsin hiihtokeskus ei ole tehnyt tai hyväksynyt sitä.

Näkymä on sama kuin Home Assistant -integraatiossa
[ha-sveitsi-rinteet](https://github.com/PilcQ/ha-sveitsi-rinteet), jota tämä ei tarvitse.

## Julkaisu Cloudflareen

1. Kirjaudu osoitteeseen [dash.cloudflare.com](https://dash.cloudflare.com) (ilmainen tili riittää).
2. **Workers & Pages → Create application → GitHub** ja valitse tämä repo.
3. Pidä nimi `sveitsi-rinteet` ja julkaisukomento `npx wrangler deploy` ja valitse **Save and Deploy**. Tallennustila luodaan automaattisesti.

Sen jälkeen jokainen muutos `main`-haaraan julkaistaan itsestään.

## Miten se toimii

| Osa | Tehtävä |
|---|---|
| `src/` | Cloudflare Worker: hakee tiedot ja vastaa osoitteessa `/api/status` |
| `public/` | Sovellus. `sveitsi-rinteet-card.js` on integraation kortti sellaisenaan. |

- Lähteitä haetaan vain, kun joku käyttää sovellusta, ja yhteisesti kaikille: rinteet enintään 10 minuutin,
  sää 30 minuutin ja aukiolot tunnin välein.
- Jos lähde ei vastaa, näkyy edellinen tieto ja sen ikä. Yli 3 tuntia vanhoja hissimääriä ei näytetä.
- Ilman verkkoyhteyttä näkyy viimeksi haettu tilanne.
- Ei kirjautumista, evästeitä eikä seurantaa.

## Kehitys

```sh
npm install
npm test        # testit
npm run check   # tyypit
npm run dev     # http://localhost:8787
```

Kun kortti päivittyy integraatiossa, kopioi uusi `sveitsi-rinteet-card.js` kansioon `public/` ja aja `npm run icons`.

## Tietolähteet

- Rinteet ja aukiolot: [sveitsinhiihtokeskus.fi](https://sveitsinhiihtokeskus.fi/rinteet/)
- Sää: Ilmatieteen laitos, avoin data ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/))
- Kuvakkeet: Material Design Icons (Apache License 2.0)

## Tue kehitystä / Support

Viat ja toiveet: [GitHub Issues](https://github.com/PilcQ/sveitsi-rinteet-app/issues)

[![Buy Me a Coffee](https://img.shields.io/badge/Buy%20Me%20a%20Coffee-pilcq-FFDD00?logo=buymeacoffee&logoColor=black)](https://buymeacoffee.com/pilcq)
