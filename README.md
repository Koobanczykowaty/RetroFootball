# RetroFootball

Dynamiczna, zręcznościowa gra piłkarska 2D w stylu pixel art, działająca w przeglądarce. Szybkie mecze 6 na 6 (bramkarz + 5 zawodników pola) przeciwko komputerowi, z prostym sterowaniem i klimatem mobilnych gier piłkarskich z lat 2000–2008.

Wszystkie grafiki są rysowane programowo (Canvas 2D), a wszystkie dźwięki syntezowane w locie (Web Audio API). Projekt nie zawiera żadnych zewnętrznych assetów.

## Technologia

- **TypeScript** (tryb `strict`)
- **Phaser 3.80**: silnik gry, renderer Canvas
- **Vite 8**: serwer deweloperski i build
- **Vitest**: testy jednostkowe logiki
- Bez backendu. Build to statyczna strona, którą można wrzucić na dowolny hosting plików.

## Wymagania

- Node.js 22.12+ (testowane na Node 26) i npm – tylko do budowania i testów; testerzy grający w gotową wersję nie potrzebują Node.js
- Nowoczesna przeglądarka (Chrome, Edge, Firefox, Safari)
- Do testu symulacyjnego (`npm run test:sim`): zainstalowany Chrome albo Edge

> Windows: jeśli `node`/`npm` nie są rozpoznawane w terminalu, dodaj `C:\Program Files\nodejs` do zmiennej PATH.

## Instalacja i uruchomienie

```bash
npm install
npm run dev        # http://localhost:3000 (otwiera przeglądarkę)
```

Build produkcyjny:

```bash
npm run build      # sprawdzenie typów (tsc) + build do dist/
npm run preview    # podgląd zbudowanej wersji
```

Zawartość `dist/` to gotowa statyczna strona (index.html + jeden plik JS).

## Komendy

| Komenda | Opis |
|---|---|
| `npm run dev` | Serwer deweloperski z hot reload |
| `npm run build` | Sprawdzenie typów i build produkcyjny do `dist/` |
| `npm run preview` | Serwuje `dist/` lokalnie |
| `npm test` | Testy jednostkowe (Vitest) |
| `npm run test:sim -- [mecze] [minuty]` | Test integracyjny: rozgrywa mecze w headless Chrome/Edge (wymaga wcześniejszego `npm run build`) |
| `npm run build:single` | Wersja na PC: cała gra w jednym pliku `release/RetroFootball.html` |
| `npm run desktop` | Uruchamia aplikację desktop (Electron) do testów |
| `npm run build:android` | Aplikacja na Androida: `release-android/RetroFootball-<wersja>.apk` (wymaga JDK 21 i Android SDK) |
| `npm run build:desktop` | Aplikacja desktop na Windows: instalator i wersja przenośna w `release-desktop/` |
| `npm run test:desktop [-- --packaged]` | Rozgrywa mecz testowy w aplikacji desktop (`--packaged`: w zbudowanym `.exe`) |
| `npm run test:lan` | Test LAN: wykrywanie gier i mecz między dwiema instancjami aplikacji na tym komputerze |
| `npm run server` | Serwer gry online na tym komputerze (port 47780) |
| `npm run test:online` | Test online: lokalny serwer i mecz między dwiema instancjami aplikacji przez ten serwer |

## Udostępnianie gry testerom

### Wersja lokalna na PC (jeden plik)

```bash
npm run build:single
```

Powstaje plik **`release/RetroFootball.html`** (~1,5 MB, ~370 KB po spakowaniu do ZIP). Wystarczy go wysłać – tester otwiera go **dwuklikiem** w Chrome, Edge lub Firefoxie. Nie trzeba nic instalować ani mieć internetu. Każdą nową wersję trzeba wysłać od nowa.

### Aplikacja desktop (Windows)

```bash
npm run build:desktop
```

W folderze **`release-desktop/`** powstają:
- **`RetroFootball-Setup-<wersja>.exe`**: instalator (skrót w menu Start i na pulpicie, odinstalowanie w ustawieniach Windows);
- **`RetroFootball-<wersja>-portable.exe`**: jeden plik uruchamiany bez instalacji.

Gra startuje w oknie 1280×720. **F11** albo przycisk PEŁNY EKRAN w USTAWIENIACH przełącza pełny ekran; rozmiar okna i tryb są zapamiętywane. Z gry wychodzi się **czerwonym krzyżykiem** w prawym górnym rogu menu głównego (albo Esc / B na padzie w menu głównym), po potwierdzeniu „WYJŚĆ Z GRY?” (domyślnie zaznaczone NIE). Z meczu: pauza → MENU GŁÓWNE → krzyżyk. Ustawienia i zapisany turniej są osobne niż w przeglądarce. Pliki nie są podpisane cyfrowo, więc Windows przy pierwszym uruchomieniu może pokazać ostrzeżenie SmartScreen („Więcej informacji” → „Uruchom mimo to”). Każdy plik ma ok. 110 MB, bo zawiera przeglądarkę Electron. 
#### Gra w sieci (LAN)

Tylko w aplikacji desktop: **GRA W SIECI** w menu głównym. Dwóch graczy na dwóch komputerach w tej samej sieci:
- Jeden wybiera **ZAŁÓŻ GRĘ** (gospodarz, P1). Drugi widzi grę na liście i ją wybiera albo używa **WPISZ IP** (adres gospodarza widać w jego poczekalni).
- **Poczekalnia:** gospodarz ustawia tryb (**RYWALE** albo **RAZEM** przeciwko komputerowi), długość meczu, poziom CPU (w trybie RAZEM), stadion (losowy albo wybrany), swoją drużynę i formację. Gość w trybie RYWALE wybiera swoją drużynę i formację. Gość naciska **GOTOWY**, gospodarz startuje mecz.
- Mecz liczy komputer gospodarza; gość wysyła tylko swoje sterowanie. Pauzować może każdy (pauza jest wspólna). W menu pauzy nie ma restartu meczu.
- Rozłączenie albo wyjście jednego z graczy kończy mecz. Po końcowym gwizdku przycisk **POCZEKALNIA** wraca do poczekalni na kolejny mecz.
- Przy pierwszym założeniu gry Windows może zapytać o dostęp do sieci: trzeba zezwolić (porty 47770 TCP i 47771 UDP). Wersja przenośna zawsze rozpakowuje się do tego samego folderu (`%TEMP%\RetroFootball`), więc zgoda zostaje zapamiętana także po aktualizacji gry. Obie strony muszą mieć tę samą wersję gry.

#### Gra online (wersja testowa, serwer lokalny)

**ONLINE** w menu głównym, w przeglądarce i w aplikacji desktop. Na razie serwer działa na własnym komputerze (hosting w chmurze będzie później):
- Uruchom serwer: `npm run server` (port **47780**; zostaw okno otwarte).
- W grze: **ONLINE → SERWER** to adres serwera: `localhost` na tym samym komputerze, adres IP komputera z serwerem w sieci domowej (np. `192.168.1.109`). Adres jest zapamiętywany.
- Jeden gracz wybiera **ZAŁÓŻ POKÓJ** i dostaje 4-znakowy **kod pokoju** (widać go w poczekalni), drugi wybiera **DOŁĄCZ KODEM** i go wpisuje. Poczekalnia działa jak w LAN (tryb RYWALE / RAZEM, ustawienia zakładającego, GOTOWY).
- Mecz liczy serwer, obaj gracze wysyłają tylko sterowanie, więc żaden nie ma przewagi opóźnienia. Pauza jest wspólna; wyjście jednego gracza kończy mecz.
- Na innym komputerze Windows może zapytać o dostęp do sieci dla Node.js (serwer): trzeba zezwolić. Strona z GitHub Pages (HTTPS) połączy się tylko z serwerem na `localhost`; do gry przez sieć domową uruchom grę przez `npm run dev -- --host` (drugi komputer otwiera `http://<IP komputera>:3000`) albo użyj aplikacji desktop.


### Aplikacja na Androida

```bash
npm run build:android
```

Powstaje **`release-android/RetroFootball-<wersja>.apk`**. Plik wysyła się na telefon i instaluje (Android zapyta o zgodę na instalację z nieznanego źródła). APK jest podpisany kluczem debug, czyli nadaje się do testów, nie do Sklepu Google Play. Gra działa w poziomie, na pełnym ekranie, ekran nie gaśnie w trakcie gry. Sterowanie: dotyk (niżej) albo pad podłączony przez Bluetooth. Przycisk **Wstecz** działa jak Esc: cofa w menu, pauzuje mecz, a w menu głównym pyta o wyjście z gry. Gra online działa jak w przeglądarce (ONLINE → SERWER: adres IP komputera z serwerem). LAN jest tylko w aplikacji desktop.

Budowanie wymaga JDK 21 i Android SDK. Skrypt szuka ich w `JAVA_HOME` / `ANDROID_HOME`, a domyślnie w `%USERPROFILE%\Android\jdk-21` i `%USERPROFILE%\Android\sdk`. Projekt Androida (Capacitor) jest w folderze `android/`, a ikony generuje `scripts/android-icon.mjs` z `public/favicon.svg`.

### GitHub Pages (link w przeglądarce)

Gra publikuje się automatycznie przy każdym `git push` na gałąź `main` (workflow `.github/workflows/deploy-pages.yml`: testy jednostkowe → build → publikacja). Jednorazowa konfiguracja:

1. Załóż konto na [github.com](https://github.com) i nowe repozytorium, np. `RetroFootball` (**publiczne** – GitHub Pages w darmowym planie działa tylko dla repozytoriów publicznych). Nie dodawaj README ani .gitignore przy zakładaniu.
2. W folderze gry (git jest w `C:\Program Files\Git\cmd`):
   ```bash
   git remote add origin https://github.com/<twoja-nazwa>/RetroFootball.git
   git push -u origin main
   ```
   Przy pierwszym pushu otworzy się okno logowania do GitHuba.
3. Na GitHubie: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
4. W zakładce **Actions** poczekaj na zielony znaczek (1–2 min). Gra będzie pod adresem **`https://<twoja-nazwa>.github.io/RetroFootball/`**.

Od tej pory wystarczy `git push`, a testerzy po odświeżeniu strony mają najnowszą wersję.

## Sterowanie

| Klawisz | Z piłką | Bez piłki |
|---|---|---|
| Strzałki | Ruch (8 kierunków) | Ruch |
| Shift | Sprint (zużywa staminę) | Sprint |
| S (przytrzymaj) | Podanie po ziemi do partnera w kierunku ruchu. Siła (pełna po 0,35 s) ustala prędkość: od 70% (krótkie wciśnięcie) do 130% normalnej (300–480 px/s) | Przełącz na najlepiej ustawionego zawodnika |
| A (przytrzymaj) | Lob nad obrońcami w kierunku strzałki (bez auto-celu). Siła (pełna po 0,35 s) ustala, jak daleko spadnie piłka: ok. 90–380 px. Odbiorcą jest partner najbliżej miejsca lądowania | Wślizg / odbiór |
| D (przytrzymaj) | Strzał (pełna siła po 0,35 s): im dłużej trzymasz, tym mocniej. ↑/↓ celuje w górny/dolny róg. Ze strzałką w stronę własnej bramki piłka leci wzdłuż strzałki (wybicie, możliwy samobój) | – |
| W | — (z piłką zmiana zawodnika jest wyłączona) | Zmiana na najlepiej ustawionego zawodnika |
| Esc / P | Pauza (Esc w menu pauzy wznawia grę) | Pauza |
| M | Wycisz dźwięk | Wycisz dźwięk |

Menu obsługuje mysz i klawiaturę (↑↓ wybór, ←→ zmiana opcji, Enter/Spacja zatwierdź, Esc wstecz).

**Pad Xbox** (podłącz przez USB lub Bluetooth i naciśnij dowolny przycisk, żeby przeglądarka go wykryła):

| Pad | Z piłką | Bez piłki |
|---|---|---|
| Lewa gałka / D-pad | Ruch | Ruch |
| RT | Sprint | Sprint |
| A (przytrzymaj) | Podanie (jak S) | Zmiana na najlepiej ustawionego zawodnika |
| B (przytrzymaj) | Strzał (jak D) | – |
| X (przytrzymaj) | Lob (jak A na klawiaturze) | Wślizg |
| LB (+gałka) | — (z piłką wyłączone) | Zmiana zawodnika (w kierunku gałki) |
| Menu (≡) | Pauza | Pauza |
| View (⧉) | Wycisz dźwięk | Wycisz dźwięk |

W menu gry: gałka / D-pad wybór, A zatwierdź, B wstecz. Pad i klawiatura działają jednocześnie, a obie kolumny są też na ekranie CONTROLS.

**Ekran dotykowy** (telefon, tablet, aplikacja na Androida): przyciski pojawiają się w meczu po pierwszym dotknięciu ekranu (w aplikacji na Androida zawsze). W przeglądarce na telefonie pierwsze dotknięcie włącza też pełny ekran w poziomie.

| Dotyk | Z piłką | Bez piłki |
|---|---|---|
| Gałka (lewa połowa ekranu, pojawia się pod kciukiem) | Ruch | Ruch |
| SPRINT (przytrzymaj) | Sprint | Sprint |
| PODAJ (przytrzymaj) | Podanie (jak S) | Zmiana zawodnika (w kierunku gałki) |
| STRZAŁ (przytrzymaj) | Strzał (jak D) | – |
| LOB (przytrzymaj) | Lob (jak A) | Wślizg |
| ❚❚ (prawy górny róg) | Pauza | Pauza |

Palec przesunięty z jednego przycisku na drugi (np. ze SPRINT na PODAJ) przełącza przycisk bez odrywania. Menu obsługuje się dotykiem, a przy wpisywaniu kodu pokoju lub adresu serwera pojawia się klawiatura telefonu. W trybie 2 GRACZY dotyk steruje graczem P1.

**Zmiana zawodnika strzałkami:** przytrzymaj strzałkę i naciśnij W (albo S bez piłki; na padzie LB), żeby wybrać zawodnika w tym kierunku: strzałka w górę wybiera zawodnika wyżej, w lewo zawodnika po lewej, działają też skosy. Niebieska strzałka nad zawodnikiem pokazuje, na kogo przełączy W.

**Główki i woleje:** gdy piłka nadlatuje górą (np. po lobie), nad zawodnikiem pojawia się znacznik: niebieski = główka, zielony = wolej. Naciśnij **D** (strzał na bramkę) albo **S** (zgranie do partnera; na padzie B / A) zanim piłka doleci: zawodnik uderzy ją, gdy znajdzie się w zasięgu (znacznik robi się biały). Liczy się wyczucie: im później naciśniesz (bliżej momentu kontaktu), tym mocniej i celniej; za wcześnie = słabo, a słaby wolej może pójść nad poprzeczką. Główka leci słabiej, ale w dół. Komputer też gra głową i wolejem (częściej i lepiej na wyższym poziomie). Strzałki przy D wybierają róg albo wybicie (w stronę własnej bramki), jak przy zwykłym strzale.

**Kontynuowanie akcji:** zawodnik, który podał piłkę (S lub A), nie wraca od razu na pozycję. Tak samo grają zawodnicy komputera. Dopóki Twoja drużyna ma piłkę (najdłużej 6 s), biegnie dalej do przodu przed piłką w swoim korytarzu i można mu ją oddać. Po stracie piłki wraca do zwykłego ustawienia. Czas i dystans wybiegnięcia ustawisz w `supportRunMax` i `supportRunLead` w `GameplayConfig.ts`.

**Podpowiedź podania:** gdy masz piłkę, żółta strzałka nad partnerem pokazuje, do kogo trafi podanie (S) w kierunku trzymanej strzałki. Bez strzałki liczy się kierunek, w którym zawodnik jest zwrócony. Gdy w danym kierunku nie ma partnera, strzałki nie ma, a podanie pójdzie w wolne pole. Bez strzałek działa wybór automatyczny opisany niżej.

**Zmiana zawodnika (automatyczna):** gdy przeciwnik ma piłkę, gra wybiera obrońcę, który stoi między nim a Twoją bramką i może go zatrzymać, a nie tego, który goni go od tyłu. Przy luźnej piłce wybiera zawodnika, który najszybciej do niej dobiegnie. Po stracie piłki przełącza automatycznie.

**Bramkarz:** gdy Twój bramkarz złapie piłkę, przejmujesz nad nim kontrolę. Możesz się przesunąć w polu karnym i zagrać S (podanie), A (wybicie lobem) lub D (długi strzał). Bramkarza z piłką nie można zaatakować, a przeciwnicy wracają wtedy na pozycje. Klawisze trzymane jeszcze z obrony (np. D do wślizgu) nie wykonają od razu akcji bramkarza: trzeba je wcisnąć ponownie. Jeśli nic nie zrobisz przez ok. 3,5 s, bramkarz sam wybije piłkę. Nad jego głową widać odliczanie z paskiem (zielony, żółty, czerwony). Po zagraniu kontrola wraca do zawodnika z pola.

> W trybie pełnoekranowym przeglądarka przechwytuje Esc do wyjścia z pełnego ekranu, więc do pauzy użyj wtedy klawisza **P**.

## Zakres gry (v0.4.1)

- **Menu główne** z animowanym tłem stadionu (na horyzoncie Stadion Narodowy i Pałac Kultury i Nauki z migoczącymi światłami; na murawie dwóch piłkarzy kiwa się ze sobą): PLAY, CONTROLS, SETTINGS, wersja gry.
- **Język polski / angielski**: menu i napisy w meczu. Domyślnie według języka przeglądarki (polska przeglądarka → polski, inaczej angielski); zmiana w SETTINGS / USTAWIENIA → JĘZYK / LANGUAGE, zapamiętywana. W wersji polskiej przycisk startu meczu i baner rozpoczęcia to „HARATAJMY!”, a karta przeglądarki nazywa się „Retro Gała”.
- **Quick Match**: wybór swojej drużyny i przeciwnika (strzałkami na kartach), długości meczu (2/4/6 min), poziomu trudności i formacji. Ustawienia są zapamiętywane w przeglądarce.
- **Drużyny**: Czerwone Orły, Białe Bociany, Złote Żubry, Zielone Smoki, Niebieskie Syreny i Fioletowe Rysie.
- **Edytor strojów** jest na razie wyłączony (nie ma go w menu). Kod został w grze (`KitEditorScene`), więc można go łatwo przywrócić. Stroje zapisane wcześniej w przeglądarce nadal obowiązują.
- **Ustawienia gry** (SETTINGS / USTAWIENIA, dotyczą wszystkich graczy-ludzi, AI bez zmian):
  - **PRĘDKOŚĆ GRY**: WOLNA / NORMALNA / SZYBKA (80% / 100% / 120% tempa zawodników, piłki i AI). Zegar meczu się nie zmienia, więc mecz trwa tyle samo minut, a ładowanie siły strzału trwa tyle samo czasu.
  - **PODANIA**: AUTO (domyślnie, podanie celuje w kolegę w kierunku strzałek, żółta strzałka pokazuje odbiorcę) albo RĘCZNE (podanie leci dokładnie w kierunku strzałek, bez wskazówki odbiorcy).
  - **LOB**: RĘCZNE (domyślnie, siła decyduje, gdzie spadnie piłka) albo AUTO (lob celuje w kolegę jak u komputera; siła nie ma wtedy znaczenia).
- **Poziomy trudności** (ekran QUICK MATCH lub SETTINGS; aktualny poziom widać w meczu w lewym górnym rogu jako `CPU: …`):
  - **EASY**: komputer wolniej reaguje i biega, rzadko i nieskutecznie atakuje wślizgiem, strzela niecelnie, bramkarz często puszcza, obrońcy często nabierają się na zwody;
  - **NORMAL**: wyrównana gra; obrońcy czasem nabierają się na zwody (ostra zmiana kierunku przy dryblingu);
  - **HARD**: szybki, agresywny pressing, skuteczne odbiory, celne strzały, mocny bramkarz; zwodów nie daje się nabrać.
  Wszystkie parametry są w `AI_PROFILES` w `GameplayConfig.ts`.
- **Role zawodników** (subtelne różnice, `ROLE_TRAITS`): napastnicy biegają nieco szybciej, szybciej się męczą, ale też szybciej odzyskują siły, i strzelają celniej i mocniej; obrońcy częściej skutecznie odbierają piłkę wślizgiem.
- **2 PLAYERS (lokalnie)**: przycisk w menu głównym. Gracz 1 wybiera drużynę na lewej karcie, gracz 2 na prawej. Urządzenia:
  - jeden pad: P1 = klawiatura, P2 = pad;
  - dwa pady: P1 = klawiatura **albo** pad 1, P2 = pad 2.

  Ekran 2 PLAYERS pokazuje bieżący przydział. Pady można podłączyć też w trakcie meczu. Każdy wybiera swoją formację, w pauzie oba wiersze formacji da się zmienić. Sterowany zawodnik P1 ma żółty znacznik, P2 zielony (tak samo oznaczenia w HUD). Pauzować może każdy (Esc/P albo Menu na padzie). Na ekranie wyboru widać, czy pad jest podłączony.

  Wiersz **TRYB** na ekranie 2 PLAYERS wybiera grę **RYWALE** (P1 przeciwko P2) albo **RAZEM** (co-op: P1 i P2 w jednej drużynie przeciwko komputerowi). W co-op lewa karta to wspólna drużyna, prawa to przeciwnik CPU; wybiera się poziom trudności i jedną wspólną formację (w pauzie zmienia ją każdy z graczy). Każdy gracz steruje swoim zawodnikiem i nie może przejąć zawodnika partnera. Podanie do zawodnika partnera przyjmuje partner. Gdy piłkę zdobędzie inny zawodnik drużyny, przejmuje go gracz, którego zawodnik jest bliżej; bramkarza z piłką przejmuje gracz bliżej własnej bramki. Przy rozpoczęciu P1 staje na środku, P2 na drugim napastniku.
- **TURNIEJ** (przycisk w menu): **LIGA** albo **PUCHAR**, od 3 do 6 drużyn. Przy każdej drużynie wybierasz **GRACZ**, **CPU** albo **NIE GRA**, więc w jednym turnieju może grać od 0 do 6 osób, na zmianę.
  - **Liga:** każdy z każdym dwa razy (mecz i rewanż), 3 pkt za wygraną, 1 za remis. O kolejności decydują punkty, potem różnica bramek, potem bramki strzelone.
  - **Puchar:** pojedyncze mecze do odpadnięcia. Przy 3, 5 i 6 drużynach część drużyn dostaje wolny los w pierwszej rundzie. Remis po 90 minutach oznacza dogrywkę (30 minut meczowych). Jeśli dalej jest remis, gra toczy się do złotego gola.
  - **Mecze:** człowiek kontra CPU gra się jak szybki mecz. Człowiek kontra człowiek gra się jak 2 GRACZY RYWALE (P1 = gospodarz, klawiatura). Mecz CPU kontra CPU można **OGLĄDAĆ** albo **POMINĄĆ** (wtedy wynik jest losowany).
  - **Zapis:** turniej zapisuje się po każdym meczu, a w menu pojawia się **KONTYNUUJ**. Naraz zapisany jest jeden turniej; nowy zastępuje stary. Licznik trofeów (wygrane ligi i puchary drużyn ludzi) widać na ekranie TURNIEJ.
- **Formacje**: **2-3** (ofensywna: 2 obrońców + 3 napastników) albo **3-2** (defensywna: 3 obrońców + 2 napastników). Swoją wybierasz na ekranie QUICK MATCH i możesz ją zmienić w trakcie meczu w menu pauzy. Komputer losuje formację przed każdym meczem.
- **Rozgrywka 6v6**:
  - ruch w 8 kierunkach z bezwładnością, sprint i stamina;
  - podania z wyborem odbiorcy w kierunku ruchu, wyprzedzające podania do biegnącego partnera;
  - ładowany strzał z celowaniem w róg i smugą przy mocnym strzale;
  - lob nad obrońcami;
  - wślizgi z ryzykiem (nieudany wślizg chwilowo wytrąca z równowagi);
  - przyjęcie piłki, które przy szybkiej piłce może się nie udać, wtedy piłka się odbija.
- **AI**:
  - formacja zależna od roli (obrońca, pomocnik, napastnik) i od pozycji piłki;
  - do piłki biegnie tylko jeden zawodnik, więc nie ma zbiegania się całej drużyny;
  - pressing, asekuracja obrońcy, podania, loby, strzały w róg dalszy od bramkarza;
  - bramkarz ustawia się między piłką a bramką, przewiduje tor strzału, rzuca się, łapie lub odbija piłkę i wznawia grę.
- **Dwa stadiony, losowane przed każdym meczem**: **Stadion Narodowy** (trybuny, biało-czerwone flagi i bandy) oraz **Blokowisko** (wydeptana trawa z łysymi plackami, kredowe linie, bramki z rurek z dziurawą siatką, bloki z wielkiej płyty, siatka, trzepak, ławki, drzewa) ze **szmacianą piłką**. Nazwa stadionu pojawia się przy rozpoczęciu meczu; zmienia się tylko wygląd, nie fizyka.
- **Przebieg meczu**: rozpoczęcie, zegar 0–90 min, przerwa, druga połowa ze zmianą stron (drużyny zamieniają się bramkami), gol ze spowolnieniem (ok. 1,5 s slow-mo z przybliżeniem kamery na bramkę), potem GOOOL!, fanfara, konfetti, wstrząs kamery i celebracja, reset pozycji, ekran końcowy ze statystykami (posiadanie, strzały, celne, podania, odbiory), REMATCH i MAIN MENU.
- **Pauza**: Resume, Restart Match, Controls, Main Menu. Gra pauzuje się też automatycznie po utracie fokusu okna.
- **Dźwięk i muzyka (8-bit, wszystko syntezowane)**: efekty w stylu starych konsol (kopnięcie, podanie, strzał, mocny strzał, odbicie, wślizg, obrona, gol, gwizdek, menu); muzyka chiptune w menu i cichszy podkład w meczu; doping kibiców (szum trybun, który rośnie przy strzałach i golach); jingle przy golu, przerwie i na koniec meczu (wygrana / porażka / remis). W ustawieniach: DŹWIĘK, MUZYKA (osobno) i GŁOŚNOŚĆ (domyślnie 10%); M wycisza wszystko.
- **Skalowanie**: proporcje 16:9 zawsze zachowane. Gra używa skali całkowitej (np. ×2 na Full HD), gdy wypełnia ona co najmniej 85% okna, w przeciwnym razie skali ułamkowej. Piksele są zawsze ostre. Działa też pełny ekran.

## Struktura projektu

```
index.html                 strona + CSS (pixelated rendering, blokada gestów)
src/main.ts                konfiguracja Phaser, skalowanie integer/fit
src/game/
  config/
    GameplayConfig.ts      WSZYSTKIE parametry gry (prędkości, siły, AI, czasy, drużyny)
    Settings.ts            ustawienia gracza (localStorage)
  logic/                   czysta logika bez Phasera (testowalna)
    PitchGeometry.ts       współrzędne boiska, wektory, formacje
    MatchWorld.ts          wspólny stan meczu + statystyki
  entities/                Player, Ball, Pitch (obiekty + rendering)
  systems/
    MatchSystem.ts         maszyna stanów meczu, wynik, zegar
    ActionSystem.ts        podanie / strzał / lob / wślizg (wspólne dla gracza i AI)
    CollisionSystem.ts     kolizje, posiadanie, przechwyty, odbiory, obrony
    AISystem.ts            zachowanie zawodników komputera i bramkarzy
    InputSystem.ts         źródła wejścia (klawiatura, bot testowy, gamepad w przyszłości)
    SoundManager.ts        efekty 8-bit, sekwencer muzyki, doping kibiców
  audio/Tunes.ts           melodie i jingle zapisane jako dane (nuty)
  scenes/                  Boot, Menu, TeamSelect, Match, Controls, Settings
  ui/                      HUD, przyciski, nawigacja klawiaturą, pauza, nakładki
  assets/AssetGenerator.ts generowanie sprite'ów pixel art
  debug/                   tryb symulacji (testy automatyczne)
tests/                     testy jednostkowe (Vitest)
scripts/sim-test.mjs       test integracyjny w headless przeglądarce
```

Przepływ jednej klatki meczu (`MatchScene.simulate`): wejście gracza → AI obu drużyn → ruch zawodników → kolizje i posiadanie → fizyka piłki → sprawdzenie gola.

## Testy

- `npm test`: 15 testów jednostkowych maszyny stanów meczu i geometrii boiska.
- `npm run test:sim`: uruchamia `vite preview` i gra w headless Chrome/Edge w dwóch trybach:
  1. **AI vs AI**: rozgrywa N meczów z restartem sceny między nimi;
  2. **bot jako człowiek**: drużyna gracza jest sterowana skryptem przez prawdziwą ścieżkę wejścia (ładowane strzały, podania, loby, wślizgi, zmiana zawodnika oraz pauza i wznowienie prawdziwym wciśnięciem Esc).

  Test kończy się błędem, jeśli wystąpi wyjątek JS, mecz nie dojdzie do przerwy albo końca, albo któraś akcja gracza nie zostanie wykonana.

Parametry URL przydatne przy tworzeniu gry:

- `?sim=3&minutes=2`: 3 mecze AI vs AI po 2 minuty; wynik w `window.__RF_SIM__`.
- `?sim=1&human=1`: jak wyżej, ale drużyna 0 sterowana botem.
- `&difficulty=easy|normal|hard`: poziom komputera w symulacji.
- `?scene=TeamSelectScene`: otwiera wybraną scenę od razu.

## Założenia projektu

- **Brak autów, rzutów rożnych, spalonych i fauli** – piłka odbija się od band. To celowa cecha gry: utrzymuje ciągłą, szybką akcję.
- Gra jest przeznaczona na komputer (klawiatura, mysz, pad Xbox). Nie ma sterowania dotykowego ani wersji mobilnej.

## Znane ograniczenia

- Tylko dwie formacje (2-3, 3-2) i dwa stadiony (Narodowy, Blokowisko). Nie ma pogody ani taktyki.
- Turniej (liga, puchar) zapisuje się tylko w przeglądarce (localStorage), bez konta. Nie ma gry online.
- Drużyny nie mają siły ani umiejętności, więc pominięte mecze CPU mają wynik czysto losowy.
- Tryb co-op (RAZEM) jest sprawdzony w automatycznych symulacjach, ale jeszcze nie na prawdziwych padach.
- Phaser zajmuje ok. 1,2 MB (ok. 320 KB gzip). Jest w osobnym pliku, więc po aktualizacji gry przeglądarka pobiera ponownie tylko kod gry (ok. 140 KB).

## Dalszy rozwój

Szczegółowy plan z priorytetami: [ROADMAP.md](ROADMAP.md).
