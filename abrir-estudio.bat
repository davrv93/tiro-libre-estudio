@echo off
REM Abre el Estudio de escenas desde un servidor local (YouTube no reproduce en paginas abiertas como archivo).
cd /d "%~dp0"
start "" http://127.0.0.1:47321/EstudioEscenas.html
python -m http.server 47321 --bind 127.0.0.1
