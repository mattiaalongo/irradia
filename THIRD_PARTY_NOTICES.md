# Third-party notices

This file lists the material in this repository that was not created for
Irradia, with its source and licence. Everything else is covered by
[`LICENSE`](LICENSE).

Last checked: 8 December 2026.

## Fonts (SIL Open Font License 1.1)

The fonts are served by the app itself (no external font service). The files in
[`src/assets/fonts/`](src/assets/fonts) are unmodified copies of the files
published by [Fontsource](https://fontsource.org) on npm. Their SHA-256 hashes
match the files in package version 5.3.0 (also in earlier versions).

| File | Family | npm package | SHA-256 |
|---|---|---|---|
| `barlow-latin-400-normal.woff2` | Barlow | `@fontsource/barlow` 5.3.0 | `b0a8ad37ac45f5fb22ced461576db72e44e295107aad7a9c8a7a4bad728fd03b` |
| `barlow-latin-500-normal.woff2` | Barlow | `@fontsource/barlow` 5.3.0 | `cd759df8ef9efc98fee14307b4eb5ba27f08b1f8f2f3ad2872432e25c89907a8` |
| `barlow-latin-600-normal.woff2` | Barlow | `@fontsource/barlow` 5.3.0 | `4b52ddd4836b592df0e4832b8286956883cdc651b015126bdd18f184b7f90cc3` |
| `barlow-semi-condensed-latin-600-normal.woff2` | Barlow Semi Condensed | `@fontsource/barlow-semi-condensed` 5.3.0 | `f158417e9207b5362f9b71a2fe779ce5bb836ad972f38445c3163af39d2c998d` |
| `figtree-latin-wght-normal.woff2` | Figtree (variable) | `@fontsource-variable/figtree` 5.3.0 | `4ba7d3d096695818fe0686be4f1e82c6b05134e18a22260336130335027462dd` |

- **Barlow** and **Barlow Semi Condensed**: Copyright 2017 The Barlow Project
  Authors (https://github.com/jpt/barlow). Licence: [`licenses/OFL-Barlow.txt`](licenses/OFL-Barlow.txt).
- **Figtree**: Copyright 2022 The Figtree Project Authors
  (https://github.com/erikdkennedy/figtree). Licence: [`licenses/OFL-Figtree.txt`](licenses/OFL-Figtree.txt).

The licence texts are copied unchanged from the official Google Fonts
repository (`google/fonts`, files `ofl/barlow/OFL.txt` and `ofl/figtree/OFL.txt`,
branch `main`, retrieved on 17 November 2026). The Barlow Semi Condensed text
(`ofl/barlowsemicondensed/OFL.txt`) is byte-for-byte identical to the Barlow
one. None of these licences declares a Reserved Font Name.

## Skill `frontend-design` (Apache License 2.0)

[`.claude/skills/frontend-design/`](.claude/skills/frontend-design) is an
unmodified copy of the `frontend-design` skill from
[`anthropics/skills`](https://github.com/anthropics/skills) (commit `2c5958e`).
It is guidance text for an AI agent, not part of the app. Its licence is in
[`.claude/skills/frontend-design/LICENSE.txt`](.claude/skills/frontend-design/LICENSE.txt),
identical to the one published in the source repository. The source repository
has no `NOTICE` file. Its `THIRD_PARTY_NOTICES.md` covers only components of
other skills that are not copied here.

## PVGIS data

The JSON files in [`src/engine/__fixtures__/`](src/engine/__fixtures__) are
responses of the PVGIS 5.3 online service, saved so that the tests run offline.
At run time the app downloads the same kind of data for the location the user
chooses.

Source: **Photovoltaic Geographical Information System (PVGIS) of the
European Commission Joint Research Centre** —
https://joint-research-centre.ec.europa.eu/photovoltaic-geographical-information-system-pvgis_en

PVGIS usage conditions, read on 8 December 2026 on the official page
https://joint-research-centre.ec.europa.eu/photovoltaic-geographical-information-system-pvgis/general-information/usage-conditions-data-protection_en
(the address read on 17 November 2026 now answers 404, and the text has
changed):

> The information provided by PVGIS is free and there are no restrictions on its
> use. For commercial software, you can use PVGIS results as long as you clearly
> acknowledge the source and do not suggest that the European Commission endorses
> your product. We ask users to acknowledge the source as Photovoltaic Geographic
> Information System (PVGIS) of the European Commission Joint Research Centre and
> to cite the main link Photovoltaic Geographical Information System (PVGIS) -
> Joint Research Centre , or to include a visible attribution such as "Data and
> calculations based on PVGIS – © European Union, Joint Research Centre" wherever
> the results are shown

The same page states that PVGIS documentation and output "do not necessarily
reflect the position or opinion of the European Commission", and that neither
the Commission nor any person acting on its behalf "is responsible for the use
that might be made of this information".

How Irradia complies: next to the results, the app shows the source note
"Dati: anno meteorologico tipo di PVGIS – © Unione europea, Centro comune di
ricerca (JRC)", with "PVGIS" linked to the main PVGIS page. The page footer
states that Irradia is independent and not connected to the European
Commission, and so do the privacy notice and this file.

The responses state the databases PVGIS used: PVGIS-SARAH3 (solar radiation)
and ERA5 (temperature and wind).

Irradia is an independent project. It is not affiliated with or endorsed by
the European Commission or the JRC.

## OpenStreetMap

The map in the app loads tiles from the OpenStreetMap tile service at run
time and shows the attribution "© OpenStreetMap contributors" on the map,
followed by the link "Segnala un errore nella mappa" ("Report a map error") to
https://www.openstreetmap.org/fixthemap, as recommended by the OpenStreetMap tile
usage policy. The browser tests use an image generated in code, not
OpenStreetMap tiles.

The README screenshots in `docs/screenshots/readme/` show OpenStreetMap map
tiles (standard tile layer, as served to the app on 8 December 2026). Map data
© OpenStreetMap contributors, available under the Open Data Commons Open
Database License (ODbL): https://www.openstreetmap.org/copyright. The
attribution is visible in each image and is repeated, with the link, next to
the images in the README. The map part of these screenshots is not covered by
the "all rights reserved" notice in `LICENSE`; the rest of the interface is.

## npm dependencies

The npm packages (React, Leaflet, Vite and the development tools) are not
included in this repository. `npm install` downloads them, each under its own
licence. The ones that end up in the app are `react`, `react-dom` and
`scheduler` (MIT) and `leaflet` (BSD-2-Clause).

The production build drops the licence comments from the JavaScript files. The
licence notices therefore travel with the app in a separate page, `/licenze`,
generated by the build (`scripts/licence-page.ts`, from Vite's `build.license`
output). It contains the licence text of every package that ends up in the
JavaScript, the runtime helper code that Vite and Rolldown add to the bundle
(MIT), and the SIL Open Font License 1.1 of the fonts. The build fails if a
licence is not on the allow-list (MIT, BSD-2-Clause, ISC). A test checks that
the production packages in `package-lock.json` are exactly these four, and CI
(`npm run check:pages`) checks that the built page lists each of them with its
version, plus Vite, Rolldown and the font licence.
