# Povezivanje kase sa Table Flow-om

Za proizvođače kasa. Kasa javlja koji su stolovi otvoreni i dobija vreme sledeće rezervacije za svaki sto. Sve ide preko HTTPS-a, a kasa uvek zove prva.

Cela veza je **jedan poziv**: na svaku promenu stola i na svakih 60 sekundi. Gotov primer u TypeScript-u je [`most/src/client.ts`](../most/src/client.ts).

## Prijava

Vlasnik lokala u Table Flow-u otvori **Podešavanja**, izabere „Kasa koju već imamo”, sačuva i napravi ključ. Ključ važi samo za taj lokal i prikazuje se jednom.

```http
POST /pos-integration/sync
Authorization: Bearer tfk_...
Content-Type: application/json
```

Ključ čuvaj na serveru ili računaru kase, ne u pregledaču.

## Zahtev

```json
{
  "session": "5d2c0a86-0a3f-4c1e-9f0e-2f6f0b7c9a11",
  "sequence": 42,
  "sentAt": "2026-12-29T19:04:11Z",
  "openTables": [
    { "tableNumber": 5, "openedAt": "2026-12-29T18:40:00Z" },
    { "tableNumber": 12 }
  ]
}
```

| Polje | Pravilo |
| --- | --- |
| `openTables` | **Svi** stolovi koji su sada otvoreni. Sto kog nema na spisku je zatvoren, a prazan niz znači da su svi slobodni. |
| | Ako kasa trenutno ne zna stanje, **izostavi polje**. Tada se ništa ne menja. |
| `tableNumber` | Broj stola u Table Flow-u. Oznake kao „Bašta 3” kasa sama prevodi u broj. |
| `openedAt` | Kada su gosti seli. Nije obavezno. |
| `session` | Nov UUID pri svakom pokretanju kase. |
| `sequence` | Broj koji raste sa svakim pozivom. Spisak koji stigne preko reda se ne primenjuje. |
| `sentAt` | Vreme na računaru kase, da se ispravi sat koji ne ide tačno. |

Vremena su u ISO 8601 obliku, sa zonom ili `Z`.

**Ne šalji** artikle, iznose, ime konobara ni kupca. Nepoznata polja server odbija sa `400`.

## Odgovor

```json
{
  "serverTime": "2026-12-29T19:04:11.310Z",
  "applied": true,
  "restaurantName": "Kafeterija Trg",
  "unknownTables": [12],
  "tables": [
    {
      "tableNumber": 5,
      "zoneName": "Bašta",
      "capacity": 4,
      "status": "OCCUPIED",
      "reservedAt": "2026-12-29T20:30:00.000Z"
    }
  ]
}
```

| Polje | Značenje |
| --- | --- |
| `applied` | `false` ako je spisak izostavljen ili je stigao preko reda |
| `unknownTables` | Poslati brojevi koji ne postoje u lokalu; ostali su primenjeni |
| `status` | `FREE`, `HELD` (gost ga upravo bira), `RESERVED` ili `OCCUPIED` |
| `reservedAt` | Početak potvrđene rezervacije čiji gost još nije stigao, najviše dva sata unapred; inače `null` |

Ime, telefon i kod gosta se ne šalju. Osoblje ih vidi u konobar panelu, gde upisuje i kod gosta.

## Greške

| Odgovor | Šta uraditi |
| --- | --- |
| `400` | Oblik zahteva nije ispravan; `message` kaže šta |
| `401` | Ključ ne važi. Prestani da šalješ i javi vlasniku |
| `409` | Lokal je u podešavanjima izabrao Table Flow kasu |
| `429` | Više od 60 poziva u minutu; sačekaj minut. Posle previše pogrešnih ključeva sačekaj pet minuta |
| `5xx` ili nema odgovora | Pokušaj ponovo, sa sve dužom pauzom do jednog minuta |

## Šta se dešava u Table Flow-u

- Otvoren sto odmah postaje crven na mapi, a zatvoren slobodan.
- **Otvaranje stola ne briše potvrđenu rezervaciju.** Dok prethodni gosti sede, rezervacija se ne otkazuje automatski. Prekida se samo nedovršen izbor gosta koji sto upravo bira na sajtu, ako počinje za najviše 15 minuta.
- Zatvaranje stola završava i boravak gosta koji je seo sa rezervacijom.
- Ako se kasa ne javi tri minuta, gosti vide „Podatak sa kase možda kasni”. Stolovi ostaju zauzeti još jedno uobičajeno trajanje rezervacije tog lokala, pa se oslobađaju.

## Pravila za kasu

1. **Kasa nikad ne čeka Table Flow.** Poziv ide u pozadini, sa rokom od nekoliko sekundi.
2. Ne slaži stare spiskove u red. Posle prekida pošalji samo najnoviji.
3. Rezervacija nije račun. Ne otvaraj račun i ne izdaj fiskalni račun zbog nje.

## Provera pre puštanja

- [ ] Otvoren, prebačen i zatvoren sto menja boju na mapi.
- [ ] Sto sa skorom rezervacijom je u kasi označen.
- [ ] Kasa bez interneta pola sata, pa povratak veze.
- [ ] Kasa ugašena dok su stolovi otvoreni, pa ponovo upaljena.
- [ ] Poništen ključ.
