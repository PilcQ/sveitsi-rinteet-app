# Sveitsin rinteet – puhelinsovellus

[![Tests](https://github.com/PilcQ/sveitsi-rinteet-app/actions/workflows/tests.yml/badge.svg)](https://github.com/PilcQ/sveitsi-rinteet-app/actions/workflows/tests.yml)
[![Julkaisu](https://github.com/PilcQ/sveitsi-rinteet-app/actions/workflows/pages.yml/badge.svg)](https://github.com/PilcQ/sveitsi-rinteet-app/actions/workflows/pages.yml)
[![Release](https://img.shields.io/github/v/release/PilcQ/sveitsi-rinteet-app)](https://github.com/PilcQ/sveitsi-rinteet-app/releases/latest)
[![License](https://img.shields.io/github/license/PilcQ/sveitsi-rinteet-app)](LICENSE)
[![Last commit](https://img.shields.io/github/last-commit/PilcQ/sveitsi-rinteet-app)](https://github.com/PilcQ/sveitsi-rinteet-app/commits/main)
[![Issues](https://img.shields.io/github/issues/PilcQ/sveitsi-rinteet-app)](https://github.com/PilcQ/sveitsi-rinteet-app/issues)
[![Stars](https://img.shields.io/github/stars/PilcQ/sveitsi-rinteet-app?style=flat)](https://github.com/PilcQ/sveitsi-rinteet-app/stargazers)
[![Buy Me a Coffee](https://img.shields.io/badge/Buy%20Me%20a%20Coffee-pilcq-FFDD00?logo=buymeacoffee&logoColor=black)](https://buymeacoffee.com/pilcq)

Hyvinkään Sveitsin avoimet hissit ja rinteet, aukioloajat, sää, UV-indeksi (kun se on vähintään 3) ja bussivuorot puhelimessa. Toimii iPhonessa ja
Androidissa ilman sovelluskauppaa: avaa osoite ja lisää se aloitusnäytölle.

> Epävirallinen sovellus. Sveitsin hiihtokeskus ei ole tehnyt tätä.

Rinnenäkymä on sama kuin Home Assistant -integraatiossa
[ha-sveitsi-rinteet](https://github.com/PilcQ/ha-sveitsi-rinteet), jota tämä ei tarvitse.

> [!TIP]
> **Avaa sovellus:** [pilcq.github.io/sveitsi-rinteet-app/](https://pilcq.github.io/sveitsi-rinteet-app/)
>
> Luetko tätä tietokoneella? Avaa sovellus puhelimeen osoittamalla koodia puhelimen kameralla:
>
> <img src="docs/qr.png" alt="QR-koodi: pilcq.github.io/sveitsi-rinteet-app" width="180">
>
> Näin saat sen puhelimen aloitusnäytölle:
>
> - **iPhone ja iPad:** avaa osoite Safarissa, valitse **Jaa** (neliö ja nuoli ylös; uudemmissa
>   iOS-versioissa valikon **⋯** takana) → **Lisää Koti-valikkoon** → **Lisää**.
> - **Android:** avaa osoite Chromessa ja valitse **Asenna**, jos sivu ehdottaa sitä. Muuten valikko **⋮** →
>   **Lisää aloitusnäytölle** → **Asenna**.
>
> Sen jälkeen sovellus avautuu omasta kuvakkeestaan ja päivittyy itsestään.

| Rinne auki | Avautuu myöhemmin (tumma teema) |
|:---:|:---:|
| <img src="docs/auki.png" alt="Sovellus iltapäivällä: rinne on auki, 5/5 hissiä ja 4/10 rinnettä, jäljellä olevat bussivuorot" width="320"> | <img src="docs/avautuu.png" alt="Sovellus aamulla tummassa teemassa: rinne avautuu klo 16, kaikki päivän bussivuorot" width="320"> |

## Jaa rinnetilanne kaverille

Puhelimessa **Lähdetäänkö laskemaan?** -rivi avaa puhelimen oman jakovalikon.
Sitä ei näytetä tietokoneen selaimessa. Näin viesti näkyy kaverille (ulkoasu vaihtelee viestisovelluksen mukaan):

<img src="docs/viesti.png" alt="Jaettu viesti: esikatselukuva, rinnetilanne ja linkki sovellukseen" width="360">

Viesti alkaa aina kysymyksellä *Lähdetäänkö laskemaan?* ja päättyy linkkiin. Väliin tulee sen hetken tilanne:

| Tilanne | Teksti |
|---|---|
| Auki nyt | Hyvinkään Sveitsissä nyt auki 5/5 hissiä ja 4/10 rinnettä, tänään 16–20. |
| Auki nyt, hissimäärät puuttuvat tai ovat yli 3 tuntia vanhoja | Hyvinkään Sveitsi on nyt auki, tänään 16–20. |
| Avautuu myöhemmin tänään | Hyvinkään Sveitsi on auki tänään 16–20: 5/5 hissiä ja 4/10 rinnettä. |
| Auki seuraavan kerran huomenna | Hyvinkään Sveitsi on auki huomenna 10–16. |
| Auki seuraavan kerran myöhemmin | Hyvinkään Sveitsi on auki la 26.12. 10–18. |
| Aukiolo ei ole tiedossa | Vain kysymys ja linkki |

Jos puhelimen kieli on englanti, viesti on englanniksi: *Shall we go skiing? Sveitsi ski centre in Hyvinkää is
open now: 5/5 lifts and 4/10 slopes, today 16–20.* Tekstit ovat tiedostossa `public/share.js` ja
esikatselukuva on `public/share.jpg`.

## Ilmoitus rinteiden ja hissien muutoksista

**Ilmoita rinnemuutoksista** -kytkin lähettää puhelimeen viestin, kun hiihtokeskus avaa tai sulkee rinteitä tai hissejä,
esimerkiksi *Rinteitä auki 5/10 (+1)*. Viesti tulee klo 7–22. Illan sulkemisesta ja samojen rinteiden avaamisesta
aamulla ei ilmoiteta. Hiihtokeskuksen sivu kertoo vain määrät, joten viestissä ei ole rinteen nimeä.

- **iPhone ja iPad:** kytkin näkyy vain aloitusnäytölle lisätyssä sovelluksessa (iOS 16.4 tai uudempi).
- **Android:** toimii myös selaimessa.

Ilmoitukset lähettää Supabase-funktio `supabase/functions/push`, jota tietokannan ajastus kutsuu 5 minuutin välein.
Tilauksesta tallennetaan vain selaimen antama ilmoitusosoite, ja se poistetaan, kun kytkin laitetaan pois päältä.

## Miten se toimii

GitHub Actions (`.github/workflows/pages.yml`) hakee tiedot 15 minuutin välein ja julkaisee sovelluksen
GitHub Pagesiin. Lähteitä haetaan siis yhteisesti kaikille käyttäjille.

| Osa | Tehtävä |
|---|---|
| `public/` | Sovellus. `sveitsi-rinteet-card.js` on integraation kortti sellaisenaan. |
| `src/` | Tietojen haku ja jäsennys |
| `supabase/` | Käyttäjämäärä ja ilmoitukset |
| `scripts/build-site.ts` | Kokoaa julkaistavan sivun ja tiedoston `status.json` |

- Jos lähde ei vastaa, näkyy edellinen tieto ja sen ikä. Yli 3 tuntia vanhoja hissimääriä ei näytetä.
- Ilman verkkoyhteyttä näkyy viimeksi haettu tilanne.
- Ajankohtaista-rivi näyttää hiihtokeskuksen uusimman tiedotteen otsikon ja linkin siihen (enintään 45 päivää vanha).
- Viikkonäkymän päivää napauttamalla näkyy päivän sää tunneittain aukioloajalta.
- UV-indeksi kertoo auringon ihoa polttavan säteilyn voimakkuuden. Se näkyy vasta arvosta 3: keltainen 3–5 (kohtalainen),
  oranssi 6–7 (voimakas) ja punainen 8 tai yli (hyvin voimakas). Keskitalvella ja illalla se on yleensä piilossa. Luku on
  mittaus Helsingin Kumpulasta, noin 50 km rinteiltä, joten pilvisyys voi olla Hyvinkäällä erilainen.
- Hissien ja rinteiden määrän vieressä näkyy muutos edelliseen aukiolopäivään, esimerkiksi *+1 eilisestä*.
- Bussirivi näyttää linjan 8 jäljellä olevat vuorot samalta päivältä ja arvion, milloin bussi on hiihtokeskuksella tai paluubussi Golftien pysäkillä. Se on piilossa viikonloppuisin, pyhinä, viimeisen
  vuoron jälkeen ja silloin, kun rinne on tänään kiinni. Ajat ja voimassaolo ovat tiedostossa `public/bus.js`: päivitä ne, kun aikataulu vaihtuu.
- Ei kirjautumista, evästeitä eikä seurantaa.
- GitHub voi myöhästyttää ajastettuja hakuja. Ajastus myös pysähtyy, jos repossa ei tapahdu mitään
  60 päivään: käynnistä se silloin uudelleen **Actions**-välilehdeltä.

### Käyttöönotto omassa kopiossa

**Settings → Pages → Source: GitHub Actions** ja sitten **Actions → Julkaisu → Run workflow**.

### Cloudflare (vaihtoehto)

Sama sovellus toimii myös Cloudflare Workerina (`src/index.ts`, `wrangler.jsonc`), jolloin tiedot haetaan
tarvittaessa 10 minuutin välein: `npx wrangler deploy`.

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
- Sää rinteillä (ennuste), luonnonlumi Hyvinkäänkylän sääasemalla ja UV-indeksi Helsinki Kumpulassa (mittaukset): Ilmatieteen laitos, avoin data ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/))
- Bussit: [Hyvinkään Liikenne](https://www.hyvinkaanliikenne.fi/aikataulut/)
- Kuvakkeet: Material Design Icons (Apache License 2.0) 

## Tue kehitystä / Support

Viat ja toiveet: [GitHub Issues](https://github.com/PilcQ/sveitsi-rinteet-app/issues)

[![Buy Me a Coffee](https://img.shields.io/badge/Buy%20Me%20a%20Coffee-pilcq-FFDD00?logo=buymeacoffee&logoColor=black)](https://buymeacoffee.com/pilcq)
