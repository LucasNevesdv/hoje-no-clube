Local country and association flag SVGs used by the country picker.

The assets were copied from `country-flag-icons` version `1.6.20` and are served
from this repository so Chromium on Windows does not depend on emoji flag glyphs.
The package license is included in `LICENSE-country-flag-icons.txt`.

The selector maps the catalog's stable country IDs to these local assets in
`frontend/src/features/saves/country-flags.ts`. England, Scotland, Wales, and
Northern Ireland use their association flags (`GB-ENG`, `GB-SCT`, `GB-WLS`,
and `GB-NIR`) separately.
