# yt-downlander

Panel internetowy do pobierania filmów i muzyki z YouTube.

Wklejasz link, wybierasz wideo MP4 (jakość najlepsza albo konkretna rozdzielczość) lub muzykę MP3, a gotowy plik pobierasz ze strony. Pobieranie działa przez yt-dlp, łączenie obrazu z dźwiękiem robi ffmpeg.

## Wymagania

- Node.js 18 lub nowszy
- yt-dlp w PATH: https://github.com/yt-dlp/yt-dlp — na Windows najprościej `winget install yt-dlp.yt-dlp`, na Linux `pip install yt-dlp` albo gotowy plik wykonywalny. Po instalacji uruchom aplikację ponownie.

## Uruchomienie

```bash
yarn install
yarn start
```

Panel działa pod adresem http://localhost:3000 — ta sama strona jest też pod `/ytdownloader`, a API pod `/api/ytdownloader`, żeby dało się ją później podłączyć pod portfolio.

## Konfiguracja

- `PORT` — port serwera (domyślnie 3000)
- `YTDLP_PATH` — ścieżka do yt-dlp, gdy nie ma go w PATH
- `MAX_DURATION_SECONDS` — maksymalny czas filmu (domyślnie 7200, czyli 2 godziny)

Pobrane pliki są usuwane po 30 minutach. Jednocześnie działają maksymalnie 2 pobierania, reszta czeka w kolejce.
