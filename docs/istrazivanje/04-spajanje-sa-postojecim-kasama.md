# Spajanje Table Flow-a sa kasama koje kafići već koriste

Istraživanje, 26.12.2026. Tema: mali program ("most") na računaru kase, uz pristanak vlasnika, koji javlja koji stolovi imaju otvoren račun i koji konobaru pokazuje rezervacije.

> **Napomena posle izrade.** Istraživanje je pisano pre programa, pa se u ponečemu razlikuje od onog što je napravljeno:
> - Odeljak 10 je završen: otvoren račun i rezervacija se čuvaju odvojeno.
> - Most je napisan u Node.js-u, a ne u C#-u, da bi delio isti kod za vezu sa kasom. Razlozi za C# iz odeljka 13 važe ako most jednog dana treba da radi kao Windows servis ili na Windows 7.
> - Opis za proizvođače u odeljku 7 je samo ideja. Važeći opis je `UGOVOR-ZA-KASE.md`.
> - Rečenica u kojoj piše da most pamti i ponavlja slanje ostvarena je drugačije: uvek se šalje samo najnoviji ceo spisak.

**Kako čitati oznake**

| Oznaka | Značenje |
|---|---|
| link odmah uz tvrdnju | činjenica iz izvora koji sam pročitao |
| **[P]** | moja inženjerska procena ili opšte tehničko znanje, bez izvora iz ovog istraživanja |
| **[T]** | sam proverio malim testom u radnom okruženju |
| **[K]** | pročitano u kodu Table Flow-a |

---

## 1. Zaključak

1. **Može da se napravi, i isti princip se već koristi u svetu.** Omnivore ima agenta koji se instalira na Windows serveru lokala ([FAQ](https://omnivoreapi.zendesk.com/hc/en-us/articles/13643276174363-Omnivore-FAQ)). Program za rezervacije Wisely preko njega sam menja status stola kada konobar otkuca stavke, a lokal samo dozvoli izlazni HTTPS ([Wisely](https://getwisely.zendesk.com/hc/en-us/articles/5026133010715)). To je tačno "sto se sam zacrveni".
2. **Nema jednog načina za sve kase.** Preporučen redosled [P]:
   1. saradnja sa proizvođačem kase,
   2. čitanje lokalne baze samo za čitanje,
   3. hvatanje porudžbine na putu do štampača u šanku,
   4. prozor pored kase ili tablet.
3. **Prozor pored kase treba napraviti prvi.** Zatvorena kasa ne može da prikaže rezervaciju, pa ti taj prozor treba u svakom lokalu, bez obzira na to kako se čitaju otvoreni stolovi. Usput rešava i kucanje koda gosta i ručno zauzimanje stola. [P]
4. **Najteže nije otvaranje nego zatvaranje stola.** Baza to zna pouzdano. Štampač ne zna uvek, pa tu treba dodatno pravilo i jedan dodir konobara (odeljak 4.4).
5. **Pravo "blankiranje" stola u kasi moguće je samo uz proizvođača.** U zatvorenoj kasi most može da upozori konobara čim otvori rezervisan sto, ali ne može da ga spreči.
6. **Table Flow mora da se dopuni pre mosta.** Postojeći `walk-in` nije dovoljan: odbija unos kad se preklapa sa rezervacijom ili je van radnog vremena, i sam ističe posle zadatog trajanja. [K] Detalji su u odeljku 10.
7. **Jezik: C# / .NET.** Razlozi su u odeljku 13.

---

## 2. Uporedna tabela

Kolone brzine i pouzdanosti su procene [P]; osnova je objašnjena u odeljcima ispod.

| Način | Vidi otvaranje | Vidi zatvaranje | Kašnjenje | Pouzdanost | Rizik po kasu | Kada odgovara |
|---|---|---|---|---|---|---|
| 5. Proizvođač (API ili webhook) | da | da | oko 1 s | najviša | nema | proizvođač hoće da sarađuje |
| 1a. Baza: Firebird, SQL Server, MySQL | da | da | 2–10 s | visoka | nizak | baza je lokalna, postoji nalog za čitanje |
| 1b. Baza: SQLite | da | da | 2–10 s | visoka | nizak u WAL režimu, srednji u starom | noviji programi na jednom računaru |
| 1c. Baza: Access, Paradox, DBF | da | da | 15–60 s | srednja | srednji | stari programi, samo ako nema štampača |
| 1d. Triger i outbox tabela | da | da | oko 1 s | visoka | visok | samo uz pisanu saglasnost proizvođača |
| 2a. Mrežni štampač (TCP 9100) | da, uz prvu porudžbinu | delimično | oko 1 s | srednja do visoka | srednji, most je na putu štampe | šank štampa porudžbine sa brojem stola |
| 2b. Windows red za štampu | da | delimično | 1–3 s | srednja | srednji | USB štampač i tekstualna štampa |
| 2c. Serijski i USB kabl | da | delimično | 1–3 s | niska do srednja | srednji | samo kad ništa drugo ne može |
| 3. Fajlovi i logovi | zavisi | zavisi | 1–60 s | zavisi od kase | nizak | kasa već piše log ili izvoz |
| 4. Čitanje ekrana | da, dok se vidi mapa stolova | da, isto | 2–10 s | niska | nizak | poslednja opcija |
| 6. Prozor pored kase, tablet, dugme | uz jedan dodir | uz jedan dodir | odmah | zavisi od osoblja | nema | svuda |

---

## 3. Način 1: čitanje lokalne baze

### 3.1 Princip

Most na svakih nekoliko sekundi pita: "koji stolovi sada imaju otvoren račun?". Dobije spisak, uporedi ga sa prethodnim i pošalje samo razliku. U bazu ništa ne upisuje.

Zašto redovno pitanje, a ne neki mehanizam za praćenje promena: kafić ima nekoliko desetina stolova, pa je upit mali. Nema potrebe da se menja tuđa baza da bi se uštedelo nekoliko upita. [P]

Pravila koja važe za svaku bazu [P]:

- poseban nalog koji sme samo da čita, i to samo potrebne tabele ili kolone;
- nalog pravi vlasnik, njegov serviser ili proizvođač. **Ne pogađamo i ne isprobavamo podrazumevane lozinke.** Ako niko nema administratorski pristup, ide se na proizvođača ili na štampač;
- kratke transakcije: otvori, pročitaj sve, zatvori;
- kratak rok čekanja: ako je red zaključan, preskoči krug;
- sto se proglašava slobodnim tek kad dva uzastopna čitanja kažu isto;
- posle ažuriranja kase most proverava da li tabele i kolone i dalje postoje. Ako ne postoje, javlja "ne znam", a ne "slobodno".

### 3.2 Firebird

Čest izbor u ovom kraju bar po jednom tragu: Stonito iz Knjaževca, firma za POS rešenja, naveden je među korisnicima Firebird-a ([IBPhoenix](https://www.ibphoenix.com/users/stonito-software)). Pun pregled domaćih programa je posebna tema.

**Režim čitanja.** Preporuka je transakcija `READ ONLY`, `READ COMMITTED`, bez čekanja:

```sql
SET TRANSACTION READ ONLY NO WAIT ISOLATION LEVEL READ COMMITTED RECORD_VERSION;
```

- U verzijama sa `ReadConsistency = 1`, što je podrazumevano, server zanemaruje `RECORD_VERSION` i svaka takva transakcija koristi doslednu sliku po naredbi ([Firebird README](https://scm.ibphoenix.com:3000/firebird/firebird-mirror/raw/branch/master/doc/README.read_consistency.md)).
- Obična `READ COMMITTED READ ONLY` transakcija ne zadržava čišćenje starih verzija zapisa. Ona sa doslednim čitanjem ga zadržava dok traje ([isti izvor](https://scm.ibphoenix.com:3000/firebird/firebird-mirror/raw/branch/master/doc/README.read_consistency.md)). Zato most ne sme da drži transakciju otvorenu satima. [P]
- Firebird čuva više verzija zapisa, pa čitanje ne zaustavlja konobara koji upisuje. [P]

**Događaji (`POST_EVENT`).** Mogu da daju obaveštenje bez stalnog pitanja, ali uz ograničenja iz [Power Firebird events](https://www.firebirdsql.org/file/documentation/papers_presentations/Power_Firebird_events.pdf):

- događaj šalje triger ili procedura u bazi, i to tek kad se transakcija potvrdi;
- stiže samo ime događaja i broj ponavljanja, bez podataka o stolu, pa opet mora da se pročita tabela;
- ide drugom vezom na nasumičnom portu, osim ako se podesi `RemoteAuxPort`.

Vredi ih koristiti samo ako kasa već ima takve događaje. Dodavanje trigera menja tuđu bazu (odeljak 3.8). [P]

**Zamke** [P]: povezivati se uvek preko Firebird servera, nikad direktno na `.fdb` fajl koji kasa koristi; ne kopirati otvoren fajl; proveriti verziju servera, jer stare verzije traže drugačiju prijavu.

### 3.3 Microsoft SQL Server Express

**Šta Express ima** (za verziju 2022, [Microsoft](https://learn.microsoft.com/sql/sql-server/editions-and-components-of-sql-server-2022)):

| Funkcija | Express |
|---|---|
| Change Tracking | da |
| Change Data Capture | ne |
| SQL Server Agent | ne |
| Najveća baza | 10 GB |

**Zaključavanje.** Podaci su iz [dokumentacije za nivoe izolacije](https://learn.microsoft.com/en-us/sql/t-sql/statements/set-transaction-isolation-level-transact-sql):

| Režim | Šta se dešava | Preporuka [P] |
|---|---|---|
| `READ COMMITTED`, snapshot isključen (podrazumevano) | čitanje uzima kratka deljena zaključavanja koja mogu nakratko da zaustave upis istih redova | **koristiti ovo**, uz kratak rok čekanja |
| `READ COMMITTED` sa `READ_COMMITTED_SNAPSHOT ON` | dosledna slika po naredbi, bez smetnje upisu | odlično ako je proizvođač već uključio |
| `SNAPSHOT` | mora prvo da se uključi `ALLOW_SNAPSHOT_ISOLATION` u bazi | ne uključivati u tuđoj bazi |
| `NOLOCK` / `READ UNCOMMITTED` | vidi i nepotvrđene izmene; redovi mogu da se pojave ili nestanu | samo rezerva, uz dvostruku potvrdu |

```sql
SET LOCK_TIMEOUT 500;            -- posle pola sekunde odustani
SET DEADLOCK_PRIORITY LOW;       -- u sukobu uvek popušta most, ne kasa
SELECT BrojStola, VremeOtvaranja FROM dbo.OtvoreniRacuni WHERE Zatvoren = 0;
```

Imena tabela su izmišljena; svaka kasa ima svoja.

**Nalog** [P]: `GRANT SELECT` samo na potrebne kolone. Uloga `db_datareader` je lakša, ali daje i kupce, cene i zaposlene, što mostu ne treba.

**Change Tracking** traži `ALTER DATABASE` i `ALTER TABLE`, a uz to se preporučuje i uključivanje snapshot izolacije ([Microsoft](https://learn.microsoft.com/en-us/sql/relational-databases/track-changes/enable-and-disable-change-tracking-sql-server)). To su izmene u tuđoj bazi, a za nekoliko desetina stolova ne donose dobit. Preskočiti. [P]

### 3.4 SQLite

- U WAL režimu čitanje i upis rade istovremeno, ali svi programi moraju biti na istom računaru; preko mrežnog diska ne radi ([SQLite](https://www.sqlite.org/wal.html)).
- **Proverio sam oba režima [T]** (SQLite 3.55). Dok drugi program drži nedovršeno čitanje:
  - stari režim (`journal_mode=delete`): upis kase puca sa `database is locked`;
  - WAL režim: upis prolazi;
  - čim se čitanje završi, upis prolazi u oba.
- Zato most mora da pročita sve odjednom i odmah zatvori upit. [P]
- Otvaranje samo za čitanje u WAL režimu radi ako pomoćni `-shm` i `-wal` fajlovi postoje i čitljivi su, ili ako folder dozvoljava da se naprave ([SQLite](https://www.sqlite.org/wal.html)).
- Dugotrajna čitanja sprečavaju skraćivanje WAL fajla, pa on raste ([SQLite](https://www.sqlite.org/wal.html)).
- Opciju `immutable` ne koristiti na živoj bazi. [P]

### 3.5 MySQL i MariaDB

Nalog sa `GRANT SELECT` na potrebne tabele, kratki upiti. InnoDB tabele daju doslednu sliku bez zaključavanja; stare MyISAM tabele zaključavaju celu tabelu, pa tu čitati ređe. [P]

### 3.6 Access, Paradox, DBF

Ovo su fajlovi, a ne serveri, pa je oprez veći.

- Access pravi pomoćni `.ldb` ili `.laccdb` fajl u istom folderu i kroz njega usklađuje zaključavanja. Svi koji dele bazu moraju smeti da čitaju, pišu i prave fajlove u tom folderu ([Microsoft](https://learn.microsoft.com/en-us/office/troubleshoot/access/lock-files-introduction)). Znači da nalog "samo za čitanje" tu nije potpun.
- Ako kasa otvara bazu ekskluzivno, most ne može da joj priđe. [P]
- Čitati na 15–60 sekundi, najbolje na računaru gde fajl stoji, ne preko mreže. [P]
- Drajveri za ove formate su često samo 32-bitni, pa most mora da postoji i u 32-bitnoj verziji. [P]
- **Ako takav lokal štampa porudžbine u šanku, izaberi štampač.** Manji je rizik da se oštete podaci. [P]

### 3.7 Kako pronaći pravu tabelu

Radi se zajedno sa vlasnikom, najbolje na rezervnoj kopiji baze ili u probnom režimu kase [P]:

1. Pre lokala pitati proizvođača; možda da opis tabela za pet minuta.
2. Popisati tabele i broj redova.
3. Vlasnik otvori probni sto sa jednom stavkom. Uporediti šta se promenilo.
4. Ponoviti za: dodavanje pića, prebacivanje na drugi sto, podelu računa, storno, predračun, naplatu.
5. Napraviti **profil kase**: ime programa, verzija, upit, pravila. Jednom napravljen profil važi za sve lokale sa istim programom i verzijom.

Profil je prava vrednost ovog pristupa. Prvi lokal sa nekom kasom je skup, svaki sledeći jeftin.

### 3.8 Triger i outbox tabela

Ideja: triger pri svakoj promeni stola upiše red u posebnu tabelu, a most je prazni. Brzo je i ne propušta kratke promene, ali rizici su veliki [P]:

- triger radi unutar transakcije kase; greška u njemu može da poništi porudžbinu konobara;
- ažuriranje kase može da ga obriše ili da pukne zbog njega;
- proizvođač dobija dobar razlog da odbije podršku;
- tabela raste ako most stane.

**Preporuka: ne raditi bez pisane saglasnosti proizvođača.** Obično čitanje daje skoro isti rezultat.

---

## 4. Način 2: hvatanje porudžbine ka štampaču u šanku

Dobar put kad je baza zatvorena. Domaće kase zaista štampaju porudžbine u šanku: Gart, na primer, ima mapu stolova i šalje porudžbinu na štampač ili ekran u šanku ([Gart](https://gart.rs/en/caffe.html)).

### 4.1 Mrežni štampač, TCP port 9100

```
Kasa  ->  most (prima na 9100)  ->  pravi štampač u šanku
              |
              +-> kopija teksta -> "Sto 12" -> Table Flow
```

U kasi se umesto adrese štampača upiše adresa mosta. Pravila [P]:

- bajtovi se prosleđuju **odmah i neizmenjeni**, u oba smera, jer kasa čita i odgovore štampača (nema papira, poklopac otvoren);
- čitanje teksta radi na kopiji, posle prosleđivanja. Greška u čitanju ne sme da zaustavi štampu;
- **ako most stane, staje i štampa u šanku.** Zato treba: automatsko ponovno pokretanje, ažuriranje samo dok je lokal zatvoren i nalepnica sa starom adresom štampača za povratak za jedan minut;
- ako most stoji na istom računaru, sluša samo na `127.0.0.1`. Ako porudžbine šalje više terminala, mora da sluša u lokalnoj mreži, pa tada dozvoliti samo adrese tih terminala.

### 4.2 Štampač priključen preko Windows-a (USB)

| Mogućnost | Šta daje | Ograničenje |
|---|---|---|
| Praćenje reda za štampu | Windows javlja da je posao dodat, upisan ili obrisan ([Microsoft](https://learn.microsoft.com/en-us/windows/win32/printdocs/findfirstprinterchangenotification)) | opisana funkcija javlja promene, a ne sadržaj papira; sama nije dovoljna za broj stola |
| Port monitor | [mfilemon](https://github.com/lomo74/mfilemon) automatski snima poslove u fajl i može da ih kroz cev preda drugom programu; Windows XP i noviji, licenca GPL-3.0 | program koji primi posao mora sam da ga prosledi pravom štampaču; za GPL kod proveriti uslove pre isporuke uz svoj proizvod |
| Virtuelni štampač mosta | isti princip, svoj kod | najviše posla oko drajvera |

**Uslov** [P]: kasa mora da šalje tekst ili ESC/POS. Ako štampa preko običnog Windows drajvera kao sliku, u poslu nema čitljivog teksta i ostaje prepoznavanje slike.

**Rok na koji treba paziti.** Microsoft gasi održavanje drajvera drugih proizvođača: od 15.1.2026. nema novih na Windows Update-u, od 1.7.2026. Windows daje prednost svom IPP drajveru, a od 1.7.2027. dozvoljene su samo bezbednosne ispravke. Postojeći drajveri mogu i dalje da se instaliraju paketom proizvođača ([Microsoft](https://learn.microsoft.com/en-us/windows-hardware/drivers/print/end-of-servicing-plan-for-third-party-printer-drivers-on-windows)). Zato je mrežni put (4.1) bolji temelj od svog drajvera. [P]

### 4.3 Serijski, paralelni i USB kabl

- **Paralelni (LPT):** [LPTProxy](https://github.com/nesto-software/LPTProxy) pretvara Raspberry Pi u štampač za kasu, prosleđuje podatke pravom štampaču i usput ih izdvaja. Traži poseban hardver.
- **Serijski (COM):** virtuelni par portova ili pasivan priključak koji samo sluša liniju. [P]
- **USB:** najteže, jer nema prostog mesta za umetanje. Često je jeftinije zameniti štampač mrežnim i koristiti 4.1. [P]

### 4.4 Kako se zna da je sto zatvoren

Porudžbina kaže da je sto otvoren. O zatvaranju štampač zna samo ono što se odštampa.

| Šta je odštampano | Zaključak | Šta radi most [P] |
|---|---|---|
| Porudžbina sa brojem stola | sto je zauzet | crveno |
| Predračun, međuzbir | gost je tražio račun, **ali još sedi** | ostaje crveno, uz oznaku "uskoro slobodan" |
| Fiskalni račun sa brojem stola | naplaćeno | posle 5 min pitati konobara, ili osloboditi po pravilu lokala |
| Fiskalni račun bez broja stola | ne zna se koji sto | konobar bira u prozoru: "Koji sto je naplaćen?" |
| Storno | deo ili cela porudžbina poništena | ne oslobađati automatski |
| Prebacivanje stola | gosti su prešli | stari sto slobodan, novi zauzet, ako kasa to štampa |
| Ništa duže vreme | ne zna se | posle npr. 3 h pitati konobara, ne oslobađati ćutke |

Predračun, međuzbir i slični papiri nisu fiskalni računi i mogu da služe samo kao pregled potrošnje ([Forbes Srbija](https://forbes.n1info.rs/biznis/propisi/istrazujemo-medjuzbir-reprezentacija-i-racun-bez-qr-koda-kako-ugostitelji-zaobilaze-placanje-poreza/)). Zato most ne sme da ih tumači kao naplatu.

**Granica:** most stoji samo između kase i štampača u šanku. **Nikad između kase i fiskalnog procesora.** Ako isti štampač štampa i račune, most iz njih uzima samo broj stola i ostalo odbacuje iz memorije. [P]

### 4.5 Čitanje teksta i naša slova

ESC/POS komanda `ESC t n` bira kodnu stranu. Vrednosti po [Epson-u](https://download4.epson.biz/sec_pubs/pos/reference_en/escpos/esc_lt.html), koji upozorava da dozvoljeni opseg zavisi od modela:

| Kodna strana | n | Pismo |
|---|---|---|
| CP437 | 0 | osnovno |
| CP866 | 17 | ćirilica |
| CP852 | 18 | latinica |
| CP855 | 34 | ćirilica |
| Windows-1250 | 45 | latinica |
| Windows-1251 | 46 | ćirilica |

Bajtovi za naša slova, provereno programom [T]:

| | Č č | Ć ć | Ž ž | Š š | Đ đ |
|---|---|---|---|---|---|
| CP852 | AC 9F | 8F 86 | A6 A7 | E6 E7 | D1 D0 |
| CP1250 | C8 E8 | C6 E6 | 8E 9E | 8A 9A | D0 F0 |

Nalazi iz testa [T]:

- "Šank - Sto 12" pročitano pogrešnom latiničnom stranom postaje "ćank - Sto 12". **Reč "Sto" i broj ostaju čitljivi**, pa za latinicu greška u kodnoj strani ne kvari broj stola.
- Za ćirilično "Сто" kodna strana mora da bude tačna: u CP855 bajtovi su `E4 E5 D6`, u CP1251 `D1 F2 EE`.
- CP866 nema srpska slova Ђ, Ћ, Љ, Њ, Џ, Ј.

Stariji štampači koriste i YUSCII, gde su naša slova na mestu znakova kao `[ ] ^ @`. To podržati kao posebnu tabelu. [P]

Pravilo za broj stola ide u profil kase. Početni obrazac:

```
(?i)(?<![^\W\d])(?:sto|stol|table|сто)(?![^\W\d])\s*(?:br\.?|broj|бр\.?|број|№|#)?\s*:?\s*([A-Z]{0,2}\d{1,3}[A-Z]?)\b(?!\s*(?:din|rsd|kom|x\b|[.,]\d))
```

Proverio sam ga na 18 izmišljenih redova [T]: hvata "Sto 12", "STO: 5", "Sto broj: 15", "Sto 12A" i "Сто бр 4", a preskače "Stock 12", "Prosto 5" i "Sto 100 din". Pravi papiri će tražiti doterivanje. Pre traženja se uklone sve ESC/POS komande, a nazivi kao "Bašta 3" idu kao posebno pravilo u profilu. [P]

### 4.6 Otvoreni kod koji može da pomogne

| Projekat | Šta radi | Za šta ga koristiti |
|---|---|---|
| [escpresso](https://gh.r-mj.com/jflaflamme/escpresso) | lažni štampač na portu 9100 sa prikazom računa; Rust, MIT; ne prosleđuje dalje | probni štampač u razvoju |
| [EscPosDecoder](https://www.github.com/maehw/EscPosDecoder) | nađen u pretrazi, nisam ga detaljno pregledao | mogući uzor za čitanje komandi |
| [mfilemon](https://github.com/lomo74/mfilemon) | port monitor za Windows, GPL-3.0 | način 4.2 |
| [LPTProxy](https://github.com/nesto-software/LPTProxy) | presretanje paralelnog štampača preko Raspberry Pi | način 4.3 |

Nisam našao gotov, održavan program koji radi baš ono što nam treba: prosledi štampu i izvuče broj stola. Posrednik za 9100 treba napisati sam; to je mali program. [P]

---

## 5. Način 3: fajlovi i logovi

Neke kase pišu log, izvoz ili fajl po porudžbini. Tada je dovoljno pratiti folder.

- `FileSystemWatcher` u .NET-u može da izgubi promene kad ih je mnogo odjednom, a jedna radnja može da napravi više događaja; dodatne događaje izazivaju i antivirusi ([Microsoft](https://learn.microsoft.com/en-us/dotnet/fundamentals/runtime-libraries/system-io-filesystemwatcher)). Zato ga koristiti samo kao signal, uz redovno čitanje foldera na 5–10 s. [P]
- Fajl otvarati tako da kasa i dalje sme da piše. Pamtiti dokle je pročitano i prepoznati kada log krene iz početka. [P]
- Izvoz na kraju dana ne pomaže, jer kasni. [P]
- Fajlove za razmenu sa fiskalnim uređajem **ne dirati, ne pomerati i ne brisati**. [P]

---

## 6. Način 4: čitanje ekrana

Dve mogućnosti: Windows UI Automation (čita dugmad i tekst iz prozora) i slika ekrana sa prepoznavanjem boje ili teksta.

- Windows servis ne vidi radnu površinu korisnika, jer svi servisi rade u odvojenoj sesiji. Microsoft savetuje poseban program u sesiji korisnika koji sa servisom razgovara preko imenovane cevi ([Microsoft](https://learn.microsoft.com/en-us/windows/win32/services/interactive-services)). Isto važi i za naš prozor pored kase.
- Ugrađeni Windows OCR zavisi od jezika instaliranih na računaru; to se proverava preko `IsLanguageSupported` ([Microsoft](https://learn.microsoft.com/en-us/uwp/api/windows.media.ocr.ocrengine)). Za srpski nisam našao potvrdu.
- Stari programi često sami crtaju mapu stolova, pa UI Automation vidi samo jedno prazno polje. [P]
- Najbolja varijanta je boja: na podešenim tačkama pogledati da li je sto u kasi crven ili zelen. Radi samo dok je mapa otvorena i nepokrivena. [P]
- Pokvari se kad se promeni rezolucija, tema ili verzija kase. [P]
- Slika ostaje samo u memoriji; ne čuva se i ne šalje. [P]

**Ocena: poslednja opcija**, samo kao dopuna prozoru pored kase. Nikad ne kucati ni klikati umesto konobara. [P]

---

## 7. Način 5: saradnja sa proizvođačem kase

Najbolji ishod: tačno otvaranje i zatvaranje, i jedini način za **pravo blankiranje stola u kasi**. Jedan dogovor pokriva sve lokale tog proizvođača.

Ponuditi mu što manje posla [P]:

**1. Kasa javlja promenu (jedan HTTPS poziv):**

```http
POST /api/pos/v1/events
Authorization: Bearer <ključ lokala>
Idempotency-Key: 6f0c...

{ "type": "table.opened", "posTableId": "12", "at": "2026-12-26T19:04:11+01:00" }
```

Tipovi: `table.opened`, `table.closed`, `table.moved`, `bill.requested`.

**2. Kasa čita rezervacije za danas:**

```http
GET /api/pos/v1/reservations?date=2026-12-26
-> [{ "posTableId": "12", "from": "...", "to": "...", "guests": 4, "state": "CONFIRMED" }]
```

**3. Kasa proverava kod gosta:**

```http
POST /api/pos/v1/reservations/check-in   { "posTableId": "12", "code": "4821" }
```

Šta ponuditi proizvođaču: besplatne rezervacije kao novu funkciju njegove kase, probni lokal, dokumentaciju i primer koda u jeziku koji koristi. Kasa mora da radi normalno i kad Table Flow ne odgovara: pozivi idu u pozadini, sa rokom od 2–3 s.

Isti ovaj API koristi i naš most, pa se piše jednom.

---

## 8. Način 6: prozor pored kase, tablet i hardver

| Rešenje | Kako radi | Dobro | Loše |
|---|---|---|---|
| **Mali prozor na kasi** | stolovi kao dugmad; jedan dodir menja stanje | nema novog uređaja, konobar je već tu | zauzima deo ekrana |
| **Tablet ili telefon** | ista stranica u pregledaču | radi uz svaku kasu, i na Androidu | još jedan uređaj |
| **NFC nalepnica ili QR na stolu** | konobar prisloni telefon, sto se zauzme | jeftino, bez baterije | konobar mora da nosi telefon |
| **Dugme na stolu ili u šanku** | pritisak šalje signal | najbrže | baterije, gubljenje, mreža |
| **Pametna utičnica** | meri potrošnju | ne govori ništa o stolu | ne koristiti za ovo |

Primer gotovog dugmeta je [Shelly BLU Button](https://www.shelly.com/blogs/documentation/shelly-blu-button-tough-1); našao sam ga u pretrazi, ali mu nisam proverio detalje. Dugmad koja gosti mogu da dohvate davaće lažne signale. [P]

Slabost svakog ručnog rešenja je zaboravljanje, naročito oslobađanja. Pomažu [P]:

- podsetnik u prozoru kad sto stoji zauzet duže od uobičajenog;
- pitanje pre dolaska rezervacije: "Sto 5 je rezervisan za 20:00, a još je zauzet. Da li je slobodan?";
- na javnoj mapi prikaz vremena poslednje promene.

---

## 9. Obrnuti smer: konobar vidi rezervaciju

| Način | Ocena | Zašto |
|---|---|---|
| **Prozor uvek na vrhu** | **glavni način** | stalno prikazuje današnje rezervacije, prima kod gosta |
| **Obaveštenje iz sistemske trake** | dopuna | lako se propusti; za "rezervacija za 15 min" je dobro |
| **Papir "REZERVISANO" iz štampača u šanku** | dopuna, na zahtev | konobar ga stavi na sto; radi i kad niko ne gleda ekran |
| **Prikaz u samoj kasi** | najbolje | samo uz proizvođača |
| **Otvaranje stola "Rezervisano" u kasi** | **ne raditi** | vidi ispod |

**Štampanje papirića** [P]: ići kroz isti posrednik kao porudžbine, da se dva posla ne pomešaju. Na papiru samo sto, vreme i broj gostiju, bez telefona. Jasno napisati da nije račun. Pošto isti most čita štampu, papirić mora da ima oznaku da ga most ne protumači kao porudžbinu.

**Zašto ne otvarati lažan račun u kasi:**

- most bi morao da upisuje u tuđi sistem ili da klikće umesto konobara, što krši osnovno pravilo; [P]
- otvoren sto bi se vratio kao "zauzet" i pokvario mapu; [P]
- na kraju dana ostaju otvoreni računi koje neko mora da stornira; [P]
- ako takav račun greškom bude naplaćen, nastaje fiskalni račun. Ispravka ide refundacijom koja mora da navede broj originalnog računa ([ePreduzetnik](https://epreduzetnik.rs/vrste-fiskalnih-racuna/)). Kazne za neizdavanje fiskalnog računa idu od 30.000 do 2.000.000 dinara, a moguća je i privremena zabrana rada ([Forbes Srbija](https://forbes.n1info.rs/biznis/propisi/istrazujemo-medjuzbir-reprezentacija-i-racun-bez-qr-koda-kako-ugostitelji-zaobilaze-placanje-poreza/)). Lažni računi u kasi zato samo otežavaju kontrolu. [P]

**Kod gosta u zatvorenoj kasi.** Zamisao je da konobar kuca kod u kasu. U zatvorenoj kasi to polje ne postoji, pa se kod kuca u naš prozor na istom ekranu:

1. Konobar otvori sto 5 u kasi kao i uvek.
2. Most vidi da je sto 5 otvoren, a rezervisan je za 20:00.
3. Prozor iskoči: "Sto 5 je rezervisan. Kod gosta?"
4. Tačan kod: rezervacija prelazi u "gost je stigao". Bez koda: konobar bira "drugi gosti" i dobija predlog da ih premesti.
5. Ako se niko ne pojavi 15 minuta posle početka, sto se oslobađa.

---

## 10. Šta treba promeniti u Table Flow-u

Pregledao sam kod. Postojeći delovi pomažu, ali signal sa kase ne treba upisivati kao običan `walk-in`:

| Nalaz [K] | Posledica |
|---|---|
| `walk-in` dobija kraj unapred (podrazumevano 120 min) | sto pozeleni posle dva sata iako gosti još sede |
| zabrana preklapanja (`reservation_no_overlap`) važi i za `walk-in` | gost sedne u 18:30 na sto rezervisan za 20:00: upis se odbija i sto ostaje "slobodan" |
| unos se odbija van radnog vremena | gosti posle zatvaranja se ne vide |
| broj stola je ceo broj | "12A" ili "Bašta 3" iz kase nema gde da stane |
| događaji rade kroz jednu instancu servera | u redu za sada, ali nema druge instance bez Redis-a |
| `DEPLOY.md`: besplatni planovi se uspavljuju | most bi stalno budio server; za rad sa kasom treba plan koji ne spava |

**Predlog** [P]: odvojiti *rezervaciju* (plan) od *prisustva* (činjenica sa kase).

- `PosConnection`: lokal, heš ključa, vrsta veze, verzija mosta, poslednje javljanje.
- `PosTableMap`: oznaka stola u kasi -> sto u Table Flow-u.
- `TablePresence`: sto, `OPEN` / `BILL_REQUESTED` / `CLOSED`, vreme, izvor (`DB`, `PRINTER`, `MANUAL`), poslednja potvrda.

Boja stola je tada spoj oba podatka:

| Kasa kaže | Rezervacija | Prikaz | Dodatno |
|---|---|---|---|
| otvoren | nema | crveno | |
| otvoren | uskoro počinje | crveno | upozorenje konobaru |
| otvoren | u toku, kod nije unet | crveno | tražiti kod |
| zatvoren | uskoro počinje | rezervisano | |
| zatvoren | u toku, prošlo 15 min | slobodno | rezervacija postaje "nije došao" |
| zatvoren | nema | zeleno | |
| most se ne javlja | bilo šta | poslednje stanje, uz "podatak star X min" | nikad automatski zeleno |

---

## 11. Veza mosta i servera

Preporuke u ovom odeljku su [P].

- **Samo izlazna veza**, HTTPS ili WebSocket na portu 443. Ruter se ne podešava i spolja se ništa ne otvara. Isti pristup koristi Omnivore ([Wisely](https://getwisely.zendesk.com/hc/en-us/articles/5026133010715)).
- **Odmah na promenu**, plus **cela slika** svih otvorenih stolova na 60 s. Cela slika ispravlja sve što je propušteno.
- Poruka nosi redni broj i vreme, pa ponovljena poruka ne pravi štetu.
- **Otkucaj na 30 s.** Bez javljanja 3 minuta: mapa pokazuje da je podatak star, a vlasnik dobija obaveštenje.

**Tvoj zahtev od najviše 10 minuta** ispunjen je sa velikom rezervom: od otvaranja stola u kasi do crvene boje realno prođe 2–10 s sa bazom ili oko sekunde sa mrežnim štampačem.

**Kad nestane interneta:**

| Ko | Šta radi |
|---|---|
| Kasa | radi normalno; most joj nikad nije uslov za rad |
| Most | nastavlja da čita, pamti poslednje stanje, ponavlja slanje sa sve dužim razmakom |
| Prozor pored kase | prikazuje poslednje preuzete rezervacije i vreme preuzimanja; kodovi mogu lokalno da se provere |
| Table Flow | pokazuje da je podatak star; za taj lokal pauzira rezervacije "za odmah", buduće ostavlja |
| Posle povratka | šalje se trenutna slika, ne cela istorija |

---

## 12. Bezbednost, pravo i privatnost

### 12.1 Bezbednost [P]

- **Najmanja prava:** servis radi pod svojim ograničenim nalogom, ne kao administrator. Port monitor je izuzetak, jer se instalira u Windows štampu.
- **Ključ po lokalu:** važi samo za taj lokal, sme da javlja stanje stolova i čita današnje rezervacije. Može da se ugasi jednim klikom u panelu.
- **Uparivanje:** vlasnik u panelu dobije jednokratni kod od 10 minuta i ukuca ga u most. Ključ se nikad ne šalje porukom.
- **Lozinka baze i ključ** čuvaju se šifrovani na tom računaru i ne šalju se na server.
- **Veza prozora i servisa:** imenovana cev sa ograničenim pristupom. Microsoft izričito savetuje pristupnu listu na cevi, jer inače može da bude dostupna i preko mreže ([Microsoft](https://learn.microsoft.com/en-us/windows/win32/services/interactive-services)).
- **Bez daljinskih komandi:** server ne može da pošalje proizvoljan SQL ili program. Profil kase dolazi potpisan i sadrži samo `SELECT`.
- **Potpisan instalacioni program** i proverene nadogradnje.

### 12.2 Autorsko pravo i licenca kase

Ovo je praktičan pregled, nije pravni savet. Osnova je [Zakon o autorskom i srodnim pravima, tekst na WIPO sajtu](https://www.wipo.int/wipolex/en/text/583239):

| Član | Šta znači za nas |
|---|---|
| 47 | zakoniti korisnik programa sme da ga koristi za namenu, i da posmatra i ispituje kako radi, dok obavlja radnje na koje ima pravo |
| 47a | dekompilacija radi povezivanja sa drugim programom dozvoljena je pod strogim uslovima; ugovorna zabrana toga je ništava |
| 54b | zakoniti korisnik baze sme da radi ono što mu treba za pristup sadržaju i uobičajeno korišćenje; suprotna odredba ugovora je ništava |

Zaključci [P]:

- Čitanje sopstvenih podataka o otvorenim stolovima ima dobro uporište. Dekompilacija nam ne treba i ne radimo je.
- Ugovor o licenci ipak može da ograniči dodatne programe ili podršku. **Pročitati ga u svakom lokalu.**
- Proizvođač može da uskrati garanciju ako se baza menja. Zato ništa ne upisujemo.
- Ministarstvo je 2026. objavilo [nacrt novog zakona](https://www.privreda.gov.rs/sites/default/files/documents/2026-03/NACRT%20ZAKONA%20O%20AUTORSKOM%20I%20SRODNIM%20PRAVIMA.pdf). Sadržaj nisam analizirao; pre prvog ugovora neka advokat potvrdi šta trenutno važi.
- Uzeti kratku **pisanu saglasnost vlasnika**: šta most čita, šta šalje, da ne dira fiskalne podatke i kako se uklanja.

### 12.3 Podaci o ličnosti (ZZPL)

Članovi su iz [Zakona o zaštiti podataka o ličnosti](https://www.paragraf.rs/propisi/zakon_o_zastiti_podataka_o_licnosti.html); primena na naš slučaj je [P].

| Član | Obaveza | Kod nas |
|---|---|---|
| 5 | samo podaci neophodni za svrhu | šalje se: oznaka stola, otvoren ili zatvoren, vreme. **Ne šalje se:** stavke, iznosi, ime konobara, kupac, PIB |
| 42 | zaštita ugrađena od početka | tekst sa papira obrađuje se u memoriji i odmah odbacuje |
| 45 | pisan ugovor sa obrađivačem | lokal je rukovalac, Table Flow obrađivač; treba ugovor sa svakim lokalom |
| 50 | mere bezbednosti prema riziku | šifrovanje, ograničen pristup, evidencija |
| 52 | obaveštavanje Poverenika, po mogućstvu u roku od 72 sata | napisati postupak unapred |

U prozoru konobara prikazati ime i broj gostiju, telefon samo na klik. Dijagnostički režim koji čuva sadržaj papira uključuje vlasnik, traje najviše sat vremena i posle se briše.

### 12.4 Fiskalni deo: šta most nikad ne radi

- ne upisuje, ne menja i ne briše ništa u bazi kase;
- ne stoji između kase i fiskalnog procesora ili kartice;
- ne pravi, ne menja i ne štampa račune;
- ne koristi režim obuke u kasi kao zamenu za pravu evidenciju. Naplata na račun za obuku znači da promet nije zabeležen ([ePreduzetnik](https://epreduzetnik.rs/vrste-fiskalnih-racuna/)).

---

## 13. Koji jezik i okruženje

**Preporuka: C# na .NET-u.**

| | .NET (C#) | Go | Node.js |
|---|---|---|---|
| Baze starih kasa | najbolje: SQL Server, Firebird, ODBC i OLE DB [P] | SQL Server i Firebird da, Access i Paradox teško [P] | drajveri postoje, stari formati problem [P] |
| Windows servis | ugrađeno, uz jedan `.exe` ([Microsoft](https://learn.microsoft.com/en-us/dotnet/core/extensions/windows-service)) | dobro [P] | traži dodatni omotač [P] |
| Prozor uvek na vrhu, ikona u traci | ugrađeno [P] | slabo [P] | Electron, veliko [P] |
| Windows štampa, UI Automation | najbolje [P] | moguće, teže [P] | preko dodataka [P] |
| 32-bitna verzija | da, za klijentski Windows ([.NET 10](https://github.com/dotnet/core/blob/main/release-notes/10.0/supported-os.md)) | da [P] | nisam proveravao |
| Isti jezik kao backend | ne | ne | da |
| Veličina | srednja [P] | najmanja [P] | velika [P] |

Jedina prednost Node-a je isti jezik kao NestJS server. Most je mali i priča sa serverom kroz običan HTTPS, pa ta prednost ne vredi koliko lakši rad sa starim bazama, štampom i prozorom.

**Go** je dobar izbor za jedan slučaj: poseban mali uređaj koji samo prosleđuje štampu. [P]

**Stari Windows je prava prepreka:**

- .NET 10 na zvaničnoj listi ima Windows 11 i samo određena izdanja Windows 10 (Enterprise i IoT); Windows 7 i 8.1 se ne pominju ([lista](https://github.com/dotnet/core/blob/main/release-notes/10.0/supported-os.md)). Na običnom Windows 10 verovatno radi, ali bez zvanične podrške; to treba probati. [P]
- Go od verzije 1.21 traži najmanje Windows 10 ili Server 2016 ([Go](https://go.dev/doc/go1.21)).
- **Za Windows 7** ne pravi posebnu verziju dok ne bude pravog kupca. Koristi tablet, ili mali poseban računar koji prosleđuje mrežnu štampu. Ako bude dovoljno takvih lokala, izlaz je verzija za .NET Framework 4.8. [P]

### Delovi programa

```
TableFlow.Most.Service   Windows servis: čita izvor, šalje na server
   ├─ izvori: SqlServer | Firebird | Sqlite | MySql | Odbc | TcpPrinter | Folder
   ├─ profili kasa (potpisan JSON: upit ili pravilo za papir)
   └─ lokalna baza: poslednje stanje, red za slanje, današnje rezervacije
TableFlow.Most.Prozor    program u sesiji korisnika: rezervacije, kod, ručni stolovi
TableFlow.Most.Update    provera potpisa, zamena verzije, povratak na staru
```

### Instalacija i nadogradnja

- Servis se pravi sa `sc.exe create`, a ponovno pokretanje posle greške sa `sc.exe failure`. Program pri grešci mora da izađe sa kodom različitim od nule; inače Windows misli da je uredno ugašen i ne podiže ga ([Microsoft](https://learn.microsoft.com/en-us/dotnet/core/extensions/windows-service)).
- Nadogradnja samo dok je lokal zatvoren, prvo na jednom lokalu, pa na svima. Čuvati prethodnu verziju za automatski povratak. [P]
- Kad most stoji na putu štampe, deo koji prosleđuje štampu treba da bude odvojen proces koji se menja što ređe. [P]

### Podrška

Najčešći pozivi biće [P]: kasa ažurirana pa upit ne radi, promenjen štampač ili IP adresa, antivirus blokirao program, računar ugašen, novi stolovi bez mape. Zato od prvog dana treba:

- strana u admin panelu: svi lokali, poslednje javljanje, verzija, poslednja greška;
- samoprovera na svaki sat: da li je izvor dostupan i da li tabele postoje;
- dugme "Pošalji dijagnostiku" bez ličnih podataka;
- dugme "Isključi most" koje vraća staro podešavanje štampača.

---

## 14. Stablo odluke

```
Da li proizvođač kase hoće da sarađuje?
├─ DA  -> NAČIN 5 (API ili webhook). Blankiranje stola radi u samoj kasi.
└─ NE ili čekamo odgovor
   │
   Da li kasa radi na Windows računaru u lokalu?
   ├─ NE (Android, tablet, oblak)
   │   ├─ porudžbine idu na mrežni štampač  -> NAČIN 2a na malom posebnom uređaju + tablet
   │   └─ ne                                -> NAČIN 6 (tablet)
   └─ DA
      │
      Da li je Windows 10 ili noviji?
      ├─ NE  -> NAČIN 6 na tabletu; uz mrežni štampač i NAČIN 2a na posebnom uređaju
      └─ DA
         │
         Da li vlasnik ili serviser može da napravi nalog samo za čitanje?
         ├─ DA
         │   ├─ SQL Server, Firebird, MySQL, SQLite -> NAČIN 1
         │   └─ Access, Paradox, DBF
         │       ├─ ima štampač porudžbina -> NAČIN 2
         │       └─ nema                   -> NAČIN 1 na 15–60 s, prvo probno
         └─ NE
            │
            Da li se u šanku štampa porudžbina sa brojem stola?
            ├─ DA, mrežni štampač        -> NAČIN 2a
            ├─ DA, USB i tekst           -> NAČIN 2b, ili zameniti štampač mrežnim
            ├─ DA, ali kao slika         -> NAČIN 6
            └─ NE
               ├─ kasa piše log ili fajl -> NAČIN 3
               └─ ništa od toga          -> NAČIN 6
```

**U svakom slučaju:** prozor pored kase ili tablet se instalira uvek. Čitanje ekrana (način 4) dolazi u obzir tek kad sve drugo otpadne i osoblje ne želi da dodiruje prozor.

### Pitanja za prvi razgovor sa lokalom

1. Kako se zove program i koja je verzija? Ko ga održava?
2. Koji Windows? Jedan računar ili više terminala?
3. Štampa li se porudžbina u šanku? Piše li na njoj broj stola? Možeš li da pošalješ sliku?
4. Kako je štampač priključen: mrežni kabl, USB ili stari serijski?
5. Da li konobari zaista otvaraju sto u kasi čim gost naruči, ili tek na kraju?
6. Da li se kuca predračun pre naplate?

**Peto pitanje je presudno.** Ako konobar kuca porudžbinu tek na kraju, nijedna tehnika neće zacrveniti sto na vreme. Tada je prozor pored kase jedino rešenje.

---

## 15. Procena posla

Sve u ovom odeljku je procena [P]. Razdvojio sam dve stvari:

- **Pisanje koda** radi AI agent (ja), pa su to minuti čistog pisanja. Sa testiranjem i ispravkama računaj nekoliko puta više.
- **Rad na terenu** rade ljudi. Tu navodim broj poseta i veličinu posla, jer za sate još nema osnove; izmeriti na prvom lokalu.

| Deo | Pisanje koda | Teren, prvi lokal sa tom kasom | Teren, svaki sledeći |
|---|---|---|---|
| Zajednička osnova: server, ključevi, mapa stolova, servis, slanje, instalacija | oko 7 min | – | – |
| Prozor pored kase i tablet (6) | oko 3 min | 1 poseta, mala | 1 poseta, mala |
| SQL Server, Firebird, MySQL, SQLite (1) | oko 1 min po bazi | 1–2 posete, srednja: traženje tabela i probe | 1 poseta, mala |
| Access, Paradox, DBF (1c) | oko 2 min | 2 posete, velika | 1 poseta, srednja |
| Mrežni štampač (2a) | oko 2 min | 1–2 posete, srednja: uzorci papira i pravila | 1 poseta, mala |
| USB štampač preko Windows-a (2b) | oko 2 min | 2 posete, velika: drajveri | 1 poseta, srednja |
| Fajlovi i logovi (3) | oko 1 min | 1 poseta, srednja | 1 poseta, mala |
| Čitanje ekrana (4) | oko 3 min | 2 posete, velika | skoro kao prvi put |
| API za proizvođača (5) | oko 2 min, uz dokumentaciju | dogovor i njihov rad; trajanje zavisi od njih | skoro ništa |
| Triger i outbox (1d) | oko 1 min | samo uz proizvođača | srednja |

**Usko grlo nije kod, nego pristup pravim kasama.** Bez pravog lokala, probne baze ili uzorka papira, način 1 i 2 mogu da se provere samo na lažnoj kasi.

### Predloženi redosled

1. Table Flow: `TablePresence`, `PosTableMap`, ključevi, API iz odeljka 7.
2. Prozor pored kase sa rezervacijama, kodom i ručnim stolovima. **Posle ovoga već može da se proda svakom lokalu.**
3. Naša probna kasa koja koristi isti API, kao primer za proizvođače.
4. Most sa SQL Server i Firebird izvorom.
5. Posrednik za mrežni štampač.
6. Prvi pravi lokal, pa tek onda ostali izvori po potrebi.

---

## 16. Šta nisam mogao da potvrdim

- Koje baze i verzije Windows-a zaista koriste domaće kase. Za to treba pitati proizvođače ili pogledati nekoliko lokala.
- Unutrašnji rad Omnivore agenta. Javne strane potvrđuju da postoji i da se statusi stolova menjaju, ali ne i kako čita podatke.
- Podršku za srpski u Windows OCR-u.
- Uslove pojedinačnih licenci domaćih kasa.
- Ponašanje jeftinih ESC/POS štampača sa našim slovima; proverava se na uzorku papira.

Obim: 42 veb upita (13 pretraga i 29 čitanja strana), pregled koda Table Flow-a i lokalni testovi za SQLite, kodne strane i obrazac za broj stola. Eat App nije dao sadržaj jer traži prijavu, a Debian zbog provere pregledača (isti dokument sam pročitao na IBPhoenix-u). Oba zakona su pročitana delimično, do 100.000 znakova, što pokriva navedene članove.
