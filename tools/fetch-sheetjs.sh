#!/usr/bin/env bash
# Muat turun SheetJS yang SAMA dengan yang dipin dalam src/Index.html, untuk ujian parse Excel.
# Jalankan dari mana-mana; fail masuk test/vendor/.
set -euo pipefail
VER="0.20.3"
DIR="$(cd "$(dirname "$0")/.." && pwd)/test/vendor"
mkdir -p "$DIR"
curl -fsSL -o "$DIR/xlsx.full.min.js" "https://cdn.sheetjs.com/xlsx-${VER}/package/dist/xlsx.full.min.js"
echo "SRI: sha384-$(openssl dgst -sha384 -binary "$DIR/xlsx.full.min.js" | openssl base64 -A)"
echo "Pastikan SRI di atas sama dengan atribut integrity dalam src/Index.html."
