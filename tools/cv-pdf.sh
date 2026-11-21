#!/bin/sh
# Regenera los PDF del currículum desde las páginas ya servidas.
# Uso: tools/cv-pdf.sh [puerto]   (por defecto 4173; arranca el build si no hay servidor)
set -eu
cd "$(dirname "$0")/.."
port="${1:-4173}"
base="http://127.0.0.1:$port"
started=
if ! curl -sf -o /dev/null "$base/cv/"; then
  node build.mjs --serve --port "$port" >/tmp/cv-pdf-serve.log 2>&1 &
  started=$!
  i=0
  while ! curl -sf -o /dev/null "$base/cv/"; do
    i=$((i + 1))
    if [ "$i" -gt 50 ]; then
      echo "el servidor no arrancó" >&2
      cat /tmp/cv-pdf-serve.log >&2
      kill "$started" 2>/dev/null || true
      exit 1
    fi
    sleep 0.1
  done
fi
tmp=$(mktemp -d)
chromium --headless --disable-gpu --no-sandbox --no-pdf-header-footer \
  --print-to-pdf="$tmp/es.pdf" "$base/cv/?intro=off" >/dev/null
chromium --headless --disable-gpu --no-sandbox --no-pdf-header-footer \
  --print-to-pdf="$tmp/en.pdf" "$base/en/cv/?intro=off" >/dev/null
if [ -n "$started" ]; then
  kill "$started" 2>/dev/null || true
  wait "$started" 2>/dev/null || true
fi
mkdir -p src/static/cv src/static/en/cv
mv "$tmp/es.pdf" src/static/cv/gonzalo-colina.pdf
mv "$tmp/en.pdf" src/static/en/cv/gonzalo-colina.pdf
rmdir "$tmp"
echo "src/static/cv/gonzalo-colina.pdf"
echo "src/static/en/cv/gonzalo-colina.pdf"
