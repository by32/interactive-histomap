#!/usr/bin/env bash
# Download the three pinned inputs of scripts/build-data.mjs into a folder.
#   scripts/fetch-sources.sh [folder]      (default: .cache/sources, 575 MB)
set -euo pipefail
cd "$(dirname "$0")/.."
dest="${1:-.cache/sources}"
mkdir -p "$dest"

# Cliopatria v0.2.2, CC BY 4.0: https://zenodo.org/records/24518977
clio_url='https://zenodo.org/api/records/24518977/files/Seshat-Global-History-Databank/cliopatria-v0.2.2.zip/content'
clio_sha='b099e8dd5efb1e7572b3ad59f5b69e2229fcd1688a46aaaefcb45cd99eb6d8d9'
clio="$dest/cliopatria.geojson"
if ! echo "$clio_sha  $clio" | sha256sum --check --status 2>/dev/null; then
  curl -fL --retry 3 -o "$dest/release.zip" "$clio_url"
  unzip -o -j -q "$dest/release.zip" '*/cliopatria.geojson.zip' -d "$dest"
  unzip -o -j -q "$dest/cliopatria.geojson.zip" cliopatria.geojson -d "$dest"
  rm "$dest/release.zip" "$dest/cliopatria.geojson.zip"
  echo "$clio_sha  $clio" | sha256sum --check
fi

# historical-basemaps, GPL-3.0
hb_commit='62d8f1a03a71f2d3ff17f2d166f7553f256bce68'
hb="$dest/historical-basemaps"
if [ "$(git -C "$hb" rev-parse HEAD 2>/dev/null)" != "$hb_commit" ]; then
  git init -q "$hb"
  git -C "$hb" fetch -q --depth 1 https://github.com/aourednik/historical-basemaps "$hb_commit"
  git -C "$hb" checkout -q FETCH_HEAD
fi

# Natural Earth v5.1.2, public domain: https://www.naturalearthdata.com
ne="$dest/natural-earth"
mkdir -p "$ne"
while read -r sum name; do
  if ! echo "$sum  $ne/$name" | sha256sum --check --status 2>/dev/null; then
    curl -fL --retry 3 -o "$ne/$name" "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/$name"
    echo "$sum  $ne/$name" | sha256sum --check
  fi
done <<'FILES'
e874b27a51d146452be360cafb3cc50c86001074a67d534113e6534682f9826b ne_50m_land.geojson
1ac90796408bc6ad6911d69448485d3c4dbf2190370080368a09976e1c9f7416 ne_10m_land.geojson
2d036f53dedec578001c5c30c2959ee7d4eebc1306900fa4367c49929ec8f2d9 ne_10m_lakes.geojson
43913ce0f5c18fe4d551d628b836af0da59ba193631767b5012a7f97b6a5b615 ne_10m_lakes_historic.geojson
bb854a900ecbd3b408df46d5e16e3e0f974ba55993f9d8b5c26e855273c0905a ne_10m_rivers_lake_centerlines.geojson
FILES

echo "npm run build:data -- --src $hb/geojson --clio $clio --ne $ne"
