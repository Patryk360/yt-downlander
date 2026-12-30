# yt-downlander

Panel internetowy do pobierania filmów i muzyki z YouTube.

Wklejasz link albo szukasz filmu po nazwie, wybierasz wideo MP4 (jakość najlepsza albo konkretna rozdzielczość) lub muzykę MP3, a gotowy plik pobierasz ze strony. Pobieranie działa przez yt-dlp, łączenie obrazu z dźwiękiem robi ffmpeg.

## Wymagania

- Node.js 18 lub nowszy
- yt-dlp: https://github.com/yt-dlp/yt-dlp — wystarczy `pip install yt-dlp` (aplikacja sama znajdzie go też jako moduł Pythona, nawet gdy folder Scripts nie jest w PATH), `winget install yt-dlp.yt-dlp` albo gotowy plik wykonywalny w PATH. Po instalacji uruchom aplikację ponownie.

## Cookies (serwer / IP z blokadą bota)

Z adresów IP centrów danych YouTube przy części filmów żąda potwierdzenia, że nie jesteś botem. Pomaga plik cookies zalogowanego konta YouTube:

1. Zaloguj się na YouTube w przeglądarce (najlepiej osobne, zapasowe konto Google).
2. Rozszerzeniem „Get cookies.txt LOCALLY” wyeksportuj cookies dla youtube.com do pliku `cookies.txt`.
3. Wgraj plik do katalogu aplikacji na serwerze jako `cookies.txt` (jest w .gitignore, nie trafia do repo) i zrestartuj aplikację.

Aplikacja sama wykrywa plik przy każdym zadaniu, więc po podmianie cookies nie trzeba nic zmieniać w kodzie. Ścieżkę da się nadpisać zmienną `YTDLP_COOKIES_PATH`. Cookies wygasają co jakiś czas — jak pobieranie znów zacznie zwracać błąd bota, wyeksportuj świeży plik. W health (`GET /api/ytdownloader/health`) pole `cookies` pokazuje, czy plik jest wgrany.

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

## Nowości 0.5.0

- **Playlisty:** wklej link do playlisty YouTube, zaznacz filmy i pobierz je hurtem jako MP3 albo MP4 (maks. 50 pozycji).
- **Lista zadań:** sekcja „Ostatnie zadania" pokazuje status i postęp wszystkich niedawnych pobrań, także po odświeżeniu strony.
- **Kod dostępu (opcjonalnie):** ustaw zmienną `ACCESS_CODE`, a panel i API będą wymagały kodu (przeglądarka zapamiętuje go na 30 dni). Bez ustawionej zmiennej strona działa jak wcześniej.
