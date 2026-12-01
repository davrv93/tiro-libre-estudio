#!/bin/bash
# Abre el Estudio de escenas desde un servidor local (YouTube no reproduce en páginas abiertas con doble clic).
cd "$(dirname "$0")"
PORT=47321
if ! curl -s -m 1 "http://127.0.0.1:$PORT/ping.js" | grep -q estudioServidor; then
  python3 -m http.server $PORT --bind 127.0.0.1 >/dev/null 2>&1 &
  SRV=$!
  trap "kill $SRV 2>/dev/null" EXIT
  sleep 1
fi
open "http://127.0.0.1:$PORT/EstudioEscenas.html"
echo "Estudio de escenas en http://127.0.0.1:$PORT/EstudioEscenas.html"
echo "Deja esta ventana abierta mientras lo usas. Ciérrala para apagarlo."
[ -n "$SRV" ] && wait $SRV
