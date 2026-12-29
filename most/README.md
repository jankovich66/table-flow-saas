# Most: veza sa kasom koju kafić već ima

Radi na računaru kase. Saznaje koji su stolovi otvoreni i javlja ih Table Flow-u, a konobaru pokazuje koji sto uskoro ima rezervaciju. Postojeća kasa se ne menja, a artikli i iznosi se ne šalju.

## Pokretanje

Potrebni su Windows 10 ili noviji i [Node.js](https://nodejs.org) 22.13 ili noviji.

1. Kopiraj folder `most` na računar kase i dvaput klikni na **`Pokreni.bat`**. Prvi put mu treba internet i oko minut.
2. U pregledaču se otvara `http://localhost:4310`. Klikni na „Nije povezano” i upiši adresu servera i ključ. Ključ se pravi u Table Flow-u: **Podešavanja**, deo „Kasa”.
3. **Drži iznad kase** izdvaja stolove u mali prozor iznad drugih programa. Radi u Chrome-u i Edge-u.

Crni prozor ostaje otvoren dok most radi. Da se most pokreće sa Windows-om, stavi prečicu do `Pokreni.bat` u folder koji otvara `shell:startup`.

Bez ikakvih podešavanja konobar sam dodiruje stolove: jednom kad gosti sednu, ponovo kad odu.

## Kada nema interneta

Stolovi se pamte na ovom računaru, a najnovije stanje se šalje čim se veza vrati. Posle tri minuta gosti na sajtu vide da podatak možda kasni.

Ako most ne može da pročita kasu, stolove **ne oslobađa**.

## Da most sam čita stolove

Kopiraj `podesavanja.primer.json` u `podesavanja.json`, izmeni ga i ponovo pokreni most. U tom fajlu je i lozinka baze, zato ne ide u Git.

Oznake koje nisu brojevi povezuju se sa brojem stola u Table Flow-u. Most u prozoru ispiše one koje ne poznaje.

```json
"stolovi": { "Bašta 3": 12, "Šank 1": 20 }
```

### Baza kase

```json
{
  "izvor": {
    "tip": "baza",
    "baza": "firebird",
    "veza": {
      "server": "127.0.0.1",
      "fajl": "C:/Kasa/KASA.FDB",
      "korisnik": "MOST",
      "lozinka": "…",
      "kodnaStrana": "WIN1250"
    },
    "upit": "SELECT BROJ AS ID, STO, OTVOREN FROM RACUNI WHERE ZATVOREN = 0",
    "svakihSekundi": 5
  }
}
```

| `baza` | Polja u `veza` | Provereno na pravoj bazi |
| --- | --- | --- |
| `postgres` | `server`, `port`, `baza`, `korisnik`, `lozinka` | da, PostgreSQL 16 |
| `sqlite` | `fajl` | da |
| `mysql` | isto kao `postgres` | **ne** |
| `sqlserver` | isto kao `postgres`, i `instanca` | **ne** |
| `firebird` | `server`, `port`, `fajl`, `korisnik`, `lozinka`, `kodnaStrana` | **ne** |

Upit vraća po jedan red za svaki otvoren račun, sa kolonama `ID`, `STO` i po želji `OTVOREN`. Dozvoljen je samo jedan `SELECT`.

**Napravi nalog u bazi koji sme samo da čita**, i to samo potrebne tabele. To je prava zaštita kase; provera upita je samo dodatna. Nalog pravi vlasnik ili serviser. Ne pogađaj lozinke.

Kako naći pravu tabelu, na probnom stolu ili kopiji baze:

```powershell
npm run pregled
```

```powershell
npm run pregled -- RACUNI
```

```powershell
npm run pregled -- --upit
```

Prva komanda prikazuje tabele koje liče na račune, druga prvih pet redova jedne tabele, a treća izvršava upit iz podešavanja. Rezultat uporedi sa kasom.

### Fajl

Za kase koje same upisuju otvorene stolove u fajl, po jedan u redu:

```json
{
  "izvor": {
    "tip": "fajl",
    "putanja": "C:/Kasa/stolovi.txt",
    "red": "^(?<sto>[^;]+);(?<otvoren>.*)$",
    "kodnaStrana": "windows-1250",
    "najstarijiMinuta": 10
  }
}
```

Obavezna je samo `putanja`. Prazan fajl znači da nema otvorenih stolova. `najstarijiMinuta` koristi samo ako kasa fajl upisuje i kad nema promena.

### Štampač u šanku

```json
{ "izvor": { "tip": "stampac", "stampac": "192.168.1.50:9100", "slusa": 9100, "kodnaStrana": "cp852" } }
```

U kasi se umesto adrese štampača upiše `127.0.0.1`. Most sve odmah prosledi štampaču i usput pročita broj stola. Ako kasa štampa sa drugog računara, dodaj `"adresa": "0.0.0.0"`, i to samo u mreži u kojoj nema gostiju.

**Ako most stane, staje i štampa u šanku.** Zato je ovo poslednji izbor. Zapiši staru adresu štampača na kasi, da može brzo da se vrati. **Nikad ga ne stavljaj ispred fiskalnog uređaja.**

Zatvaranje stola se vidi samo ako na računu piše broj stola. Inače ga konobar oslobađa u prozoru, a most sam zaboravlja sto posle tri sata bez porudžbine (`zaboraviPosleMinuta`). Kako se prepoznaju nalozi menja se u polju `pravila`: `sto`, `otvara`, `zatvara`, `zanemari`.

## Bezbednost

- Prozor je dostupan samo sa ovog računara.
- Ključ i lozinka baze su u folderu `podaci` i fajlu `podesavanja.json`, nešifrovani. Računar kase treba da ima lozinku za Windows.
- Ako se računar izgubi, vlasnik u Table Flow-u poništi ključ.

## Za razvoj

| Komanda | Šta radi |
| --- | --- |
| `npm test` | Prevodi TypeScript i pokreće testove |
| `npm start` | Pokreće preveden program |

Promenljive `MOST_PORT`, `MOST_PODACI` i `MOST_PODESAVANJA` menjaju port i mesto fajlova. Nov način čitanja kase je klasa koja ispunjava `Source` iz `src/sources/source.ts`, prijavljena u `src/sources/index.ts`.
