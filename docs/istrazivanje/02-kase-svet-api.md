# Kase u svetu i njihovi API-ji: šta preuzimamo za Table Flow konektor

Stanje na dan 26.12.2026.

**Kako čitati ovaj dokument**

- Pored svake činjenice stoji izvor.
- **[NIJE POTVRĐENO]** znači da nisam našao ili nisam mogao da otvorim izvor. Ne oslanjati se na to pre provere.
- **[SEKUNDARNO]** znači da izvor nije zvanična dokumentacija proizvođača.
- **[PREPORUKA]** je moj inženjerski predlog, nije činjenica iz izvora.
- Stranice su čitane preko alata koji pravi sažetak. Pre kodiranja konektora za konkretnu kasu, polja i nazive treba proveriti u originalnoj dokumentaciji.

---

## 1. Zaključak

1. **Skoro nijedna velika kasa nema opštu komandu "blokiraj sto".** Postoje dva obrasca:
   - **A: rezervacija kao objekat u kasi**, sa stolom, početkom i trajanjem. Tako rade Poster, iiko i Lightspeed K-Series, a r_keeper ima banket porudžbinu.
   - **B: kasa otvara račun tek kad gost sedne.** Tako rade OpenTable sa Square, SevenRooms sa Lightspeed, ResDiary sa Simphony i Eat App.
   - Zahtev vlasnika (sto blanko u kasi tokom termina) traži obrazac A. Gde ga kasa nema, blokadu mora da prikaže naš dodatak pored kase.
2. **Najbolji uzori za naš ugovor su API-ji koje rezervacione platforme nude kasama**, jer je to tačno naša pozicija:
   - TableCheck POS API v1,
   - Eat App 2-way POS sync,
   - Tyro Connect Booking API,
   - Lightspeed K-Series Reservations.
3. **Potvrda kodom gosta nije nađena ni u jednoj pregledanoj integraciji.** Najbliže je ResDiary, koji broj rezervacije upisuje u račun. To može da bude naša razlika na tržištu.
4. **"Real time" je u praksi mešavina push-a i povlačenja.** SevenRooms podatke o računu iz Lightspeed-a povlači na 30 sekundi. Interval od 10 minuta zato treba da bude samo sigurnosna mreža.
5. **Za postojeći Table Flow kod postoji konkretna prepreka.** Zauzeće iz kase ne sme da se upisuje kao obična `WALK_IN` rezervacija, jer će ga baza odbiti čim uskoro postoji rezervacija za isti sto. Detalji su u odeljku 6.1.

---

## 2. Pregled kasa

### 2.1 Zbirna tabela

| Kasa | Stolovi kroz API | Događaj: račun otvoren / izmenjen / zatvoren | Slanje rezervacije ili blokada stola | Autentikacija | Odobrenje partnera | Ograničenje broja zahteva |
|---|---|---|---|---|---|---|
| **Lightspeed K-Series** | Da, raspored sale i otvoren račun po stolu | Da: OPEN, UPDATE, CLOSE | **Da**, kreiranje i izmena rezervacije | OAuth2; za deo rezervacija Bearer ili API ključ | Da | Nije objavljeno |
| **iiko** (Syrve) | Da, sekcije i stolovi | Webhook podešavanja postoje; nazivi događaja [NIJE POTVRĐENO] | **Da**, rezervacija sa promenom stola i otkazom | API login, token traje 1 sat | [NIJE POTVRĐENO] | [NIJE POTVRĐENO] |
| **Poster POS** | Da, lista stolova | Da, webhook za otvorene porudžbine | **Da**, sto + početak + trajanje | Access token | Za sopstveni nalog postoji lični token; za prodavnicu aplikacija [NIJE POTVRĐENO] | Nije navedeno |
| **r_keeper 7** | Sto se navodi pri otvaranju porudžbine | Push [NIJE POTVRĐENO]; lista se čita upitom | **Delimično**, banket sa vremenom i trajanjem | Korisnik i lozinka na lokalnom serveru | Pominje se licenca za upis | [NIJE POTVRĐENO] |
| **Oracle Simphony** (STS Gen2) | Samo naziv stola na računu | Da, obaveštenje o promeni računa | Ne; otvara se račun kad gost sedne | HMAC na obaveštenjima; pristup API-ju [NIJE POTVRĐENO] | [NIJE POTVRĐENO] | [NIJE POTVRĐENO] |
| **Toast** | Polje stola na porudžbini | Da, `order_updated` sa celom porudžbinom | [NIJE POTVRĐENO] | Klijentski pristup | Da za webhook i upis [SEKUNDARNO] | 20/s i 10.000 na 15 min |
| **Square** | **Ne** | Webhook za porudžbine, bez stola | Ne kroz javni API | OAuth ili lični token | Dublja veza sa stolovima samo kod partnera (zaključak) | [NIJE POTVRĐENO] |
| **Clover** | **Ne**, Dining je zatvoren | Webhook postoji, sadržaj nije proveren | Ne | OAuth trgovca | Da, odobrenje aplikacije | Postoji, brojke nisu nađene |
| **Loyverse** | Ne pominju se | Webhook; otvoreni računi ne mogu da se kreiraju | Ne | Bearer token ili OAuth 2.0 | Lični token dovoljan za svoj nalog | 300 na 300 s |
| **Lightspeed O-Series** | [NIJE POTVRĐENO] | [NIJE POTVRĐENO] | Integracija sa SevenRooms postoji | [NIJE POTVRĐENO] | [NIJE POTVRĐENO] | [NIJE POTVRĐENO] |
| **Revel, SumUp/Tiller, Zettle** | [NIJE POTVRĐENO] | [NIJE POTVRĐENO] | [NIJE POTVRĐENO] | [NIJE POTVRĐENO] | [NIJE POTVRĐENO] | [NIJE POTVRĐENO] |

Izvori za svaki red su u odeljcima ispod.

### 2.2 Lightspeed Restaurant K-Series: najzreliji javni model

- Obaveštenja o porudžbini imaju tri tipa. OPEN stiže pri otvaranju, UPDATE pri dodavanju stavki ili uplati, CLOSE kad je plaćeno i zatvoreno. Izvor: https://api-portal.lsk.lightspeed.app/guides/integration-guides/reservations/reservations-example-webhook
- Poruka nosi redni broj (`sequenceId`), identifikator rezervacije na platformi (`platformReservationId`), naziv i broj stola, broj gostiju i iznose. Kod podele računa nova porudžbina pokazuje na originalnu. Isti izvor.
- Za platforme postoji kreiranje i izmena rezervacije (PUT), profil platforme i aktivacija ili deaktivacija integracije po lokalu. Izvor: https://api-portal.lsk.lightspeed.app/guides/integration-guides/reservations/reservations-features
- [SEKUNDARNO] Statusi rezervacije su SCHEDULED, SEATED, DEPARTED, CANCELLED i NO_SHOW. Ako se pri smeštanju ne pošalje ispravan sto, porudžbina se ne otvara. Refresh token traje 14 dana. Izvor: https://github.com/marcusprosch/lightspeed/blob/claude/lightspeed-mcp-integration-qIZxY/docs/lightspeed-k-series.md
- [SEKUNDARNO] Nezavisni programeri prolaze prijavu i odobrenje. Lokal sa sopstvenom integracijom nema webhook i mora da proverava promene upitom. Broj dozvoljenih zahteva nije javan. Izvor: https://supergood.ai/api-report-card/lightspeed-restaurant
- Referenca ima i operacije za raspored sale i otvoren račun po stolu. Potvrđen je samo naslov, jer se strana učitava dinamički: https://api-docs.lsk.lightspeed.app/operation/operation-apelookupfloorplans i https://api-docs.lsk.lightspeed.app/operation/operation-apechecklookup
- [NIJE POTVRĐENO] Da li konobar u kasi vidi buduću rezervaciju na stolu pre nego što gost sedne.

### 2.3 iiko / Syrve

Zvanična dokumentacija (https://api-ru.iiko.services/docs) ne dozvoljava automatsko čitanje, pa je ovo iz opisa javnih klijentskih biblioteka. Sve je [SEKUNDARNO].

- Rezervacije imaju operacije: kreiranje, otkazivanje, promena stolova, promena očekivanog početka, status, spisak sekcija sale i zauzetost sekcija. Izvor: https://pypi.org/project/iikocloudapi/1.0.0/
- Porudžbine za stolom mogu da se čitaju po stolu, a postoji i učitavanje porudžbina otvorenih na samoj kasi. Kreiranje je asinhrono, pa se rezultat naknadno proverava. Isti izvor.
- Podešavanja webhook-a mogu da se čitaju i menjaju. Isti izvor.
- Token traje 1 sat, a API login se pravi u iikoWeb. Porudžbina nosi identifikatore stolova dobijene iz spiska sekcija. Izvor: https://pkg.go.dev/github.com/wollzy/iiko-go
- **Zašto je bitno:** ovo je najpotpuniji skup za "blokiraj sto u kasi". Naš ugovor treba da ima iste operacije.
- [NIJE POTVRĐENO] Tačni nazivi webhook događaja i da li Syrve ima potpuno isti API.

### 2.4 Poster POS

- `incomingOrders.createReservation` traži lokal, sto, početak i trajanje u sekundama, najmanje 1800 (30 minuta). Status je nov, prihvaćen ili otkazan. Izvor: https://dev.joinposter.com/en/docs/web/incomingOrders/createReservation
- Na toj strani nije opisana greška za sto koji je već zauzet. Isti izvor.
- Dokumentacija u meniju ima i "stolovi za rezervaciju", "lista rezervacija" i "lista stolova". Izvor: https://dev.joinposter.com/en/docs/api
- Webhook postoji za otvorene porudžbine (`transaction`) i za onlajn porudžbine i rezervacije (`incoming_order`). Izvor: https://dev.joinposter.com/en/docs/web/webhooks
- Ako primalac ne vrati 200, Poster ponavlja do 15 puta tokom dva dana. Kad više od polovine poruka ostane bez odgovora, privremeno prestaje da šalje nove. Isti izvor.
- Potpis je MD5 nad poljima i tajnom aplikacije. Isti izvor. [PREPORUKA] Ovo ne kopirati, HMAC-SHA256 je bolji izbor.
- **Zašto je bitno:** od kasa sa javnom dokumentacijom, Poster je najdirektniji kandidat za prvi pravi konektor, jer jednim pozivom zauzima sto na određeno vreme. Koliko ga kafića u Srbiji koristi nije predmet ovog dokumenta.

### 2.5 r_keeper 7

- XML komande pokrivaju spisak porudžbina, otvaranje porudžbine (sto je jedino obavezno polje), dodavanje stavki i zatvaranje prazne posete. Banket se otvara istom komandom, uz vreme početka, trajanje i nosioca. Izvor: https://docs.restera.com/translate/work-with-orders-106823681.html
- Veza ide na lokalni server u objektu. HTTPS varijanta postoji od verzije 7.5.5.0, a za upis stavki se pominje licenca. Izvor (stara strana, upućuje na noviju): https://docs.restera.com/fortranslate2/rk7-xml-interfaces-93629278.html
- **Zašto je bitno:** ovo je primer kase kod koje mora da postoji naš program na računaru u lokalu.
- [NIJE POTVRĐENO] Čitanje samo izmena od prethodnog upita i slanje događaja prema spolja.

### 2.6 Oracle Simphony (Transaction Services Gen2)

- API ima račune, obaveštenja, konfiguraciju i proveru veze. Na spisku nema ni stolova ni rezervacija. Izvor: https://docs.oracle.com/en/industries/food-beverage/simphony/omsstsg2api/rest-endpoints.html
- Računi se filtriraju po nazivu stola i vremenu. Podrazumevano se vraćaju samo otvoreni, uz naziv stola, broj gostiju i status. Izvor: https://docs.oracle.com/en/industries/food-beverage/simphony/omsstsg2api/op-api-v1-checks-get.html
- Vremenski filter se odnosi na **kreiranje** računa. Kasnije izmene se zato ne vide preko njega (moj zaključak), pa treba čitati ceo spisak otvorenih računa.
- Obaveštenje je potpisano sa HMAC-SHA256 nad sirovim telom, uz identifikator ključa. Šalje se **samo jednom**, bez ponavljanja, a primalac ima 15 sekundi za odgovor. Izvor: https://docs.oracle.com/en/industries/food-beverage/simphony/omsstsg2api/op-webhook-post.html
- **Pouka:** jedna izgubljena poruka znači pogrešan sto na mapi, zato je povremeno poređenje celog stanja obavezno.

### 2.7 Toast

- Webhook `order_updated` stiže kod nove i izmenjene porudžbine i nosi **celu porudžbinu**, sa vremenima otvaranja, plaćanja i zatvaranja. Može da pređe 600 KB. Polje za sto postoji, ali je u primeru prazno. Izvor: https://doc.toasttab.com/doc/devguide/devOrdersWebhookRef.html
- Dozvoljeno je 20 zahteva u sekundi i 10.000 na 15 minuta. Za masovno čitanje porudžbina važi 5 u sekundi po lokalu, a preporučen razmak kod istorijskih upita je najmanje 5 do 10 sekundi. Izvor: https://doc.toasttab.com/doc/devguide/apiRateLimiting.html
- [SEKUNDARNO] Lokal može sam da napravi pristup samo za čitanje, uz odgovarajući paket i samo u SAD. Webhook i upis idu preko partnerskog programa. Izvor: https://github.com/karanshukla/openresto/issues/459

### 2.8 Square

- Raspored sale, sekcije, stolovi i mesta se ne mogu ni čitati ni menjati kroz API. Neplaćena porudžbina poslata kroz API se ne vidi u restoranskoj kasi. Odgovor je dao Square-ov bot, a pregledao ga je zaposleni. Izvor: https://developer.squareup.com/forums/t/inquiry-regarding-adding-unpaid-order-to-table-getting-floor-section-tables-information/21815
- OpenTable ipak ima tu vezu: kad gost sedne, u kasi se otvara račun za taj sto. Izvor: https://squareup.com/help/us/en/article/7878-opentable-and-square-for-restaurants
- Iz te dve činjenice zaključujem da je pristup stolovima poseban dogovor sa partnerima.

### 2.9 Clover

- Clover Dining čuva stolove i raspored gostiju u zatvorenom formatu. Porudžbine poslate spolja se vide u drugim Clover aplikacijama, ali ne i u Dining-u. Izvor: https://docs.clover.com/dev/docs/orders-faqs
- [SEKUNDARNO] Odobrenje aplikacije može da traje do 8 nedelja. Izvor: https://github.com/karanshukla/openresto/issues/459
- **Zaključak:** za naš slučaj neupotrebljiv bez posebnog dogovora.

### 2.10 Loyverse

- 300 zahteva na 300 sekundi. Otvoren račun ne može da se napravi kroz API. Potpis webhook-a postoji samo kod OAuth 2.0 varijante i koristi SHA-1. Izvor (forum proizvođača): https://loyverse.town/topic/8463-loyverse-api-guide-key-developer-tips-limits-and-mistakes-to-avoid/
- Stolovi se tu ne pominju. [NIJE POTVRĐENO] da li otvoreni računi mogu makar da se čitaju. Ako ne mogu, sto bi pocrveneo tek posle naplate, što je prekasno.

### 2.11 Posrednici između kasa i aplikacija

- **Tyro Connect (Australija)** je najbliži uzor. Rezervacija ide od aplikacije ka kasi, a događaji stola od kase ka aplikaciji. Statusi stola su SEATED, DINING, CLOSING i FINALISED. Kasa javlja i goste bez rezervacije, a veza je webhook ili websocket. Izvor: https://docs.connect.tyro.com/pos/apis/booking
- **Deliverect** od kase traži samo spisak stolova i potpisuje zahtev HMAC-SHA256 zaglavljem. Statusi i rezervacije nisu deo te operacije. Izvor: https://developers.deliverect.com/v1.1-restaurants/reference/pos_tables_locationid
- **Omnivore/Olo, Chift i Rail:** [NIJE POTVRĐENO]. Nisam našao zvaničnu dokumentaciju koja odgovara na pitanja iz zadatka.

### 2.12 Šta je ostalo otvoreno

Za Revel, SumUp/Tiller i Zettle pretraga je vratila samo tuđe opise, bez zvanične strane o stolovima i rezervacijama. Za Lightspeed O-Series je potvrđeno samo da postoji strana o povezivanju sa SevenRooms: https://o-series-support.lightspeedhq.com/hc/en-us/articles/31329259118107-Setting-up-the-SevenRooms-integration

---

## 3. Kako rezervacione platforme prevode statuse iz kase

### 3.1 TableCheck: jedina objavljena tabela prevoda

Izvor za ceo odeljak: https://tablecheck.atlassian.net/wiki/spaces/API/pages/44958898/POS+v1

| Status stola iz kase | Status rezervacije |
|---|---|
| `occupied` | `seated` |
| `bill_printed` | `check_req` |
| `paid` | `paid` |
| `cleaning` | `paid` |
| `vacant` | `paid` |

- Kasa šalje račun sa svojim brojem kao ključem. Platforma ga vezuje redom: ranija veza, pa identifikator rezervacije, pa poklapanje po broju gostiju, stolu i vremenu. Ako ništa ne odgovara, pravi novu rezervaciju.
- Status stola može da se pošalje i samostalno, bez računa. To je korisno za jednostavne kase.
- Nazivi stolova moraju da budu identični u oba sistema.
- Rezervacija ka kasi ide u dva koraka: kratka poruka "nešto se promenilo", pa kasa preuzme sveže podatke.

### 3.2 Ostale platforme

| Platforma i kasa | Iz platforme u kasu | Iz kase u platformu | Izvor |
|---|---|---|---|
| **SevenRooms + Lightspeed K** | Gost sedne: otvara se račun sa oznakom R. Ako račun već postoji, novi se ne pravi. | Kursevi pomeraju status samo unapred. Plaćanje daje "Paid". Sto ručno oslobađa hostesa. Podaci o računu se povlače na 30 s. | https://k-series-support.lightspeedhq.com/hc/en-us/articles/23105693114651-Setting-up-the-SevenRooms-integration |
| **SevenRooms + Focus** | Identifikator i detalji rezervacije | Početak svakog računa. Više računa može da pripada jednoj rezervaciji. Neuspelo vezivanje se ponavlja. | https://focuspossupport.zendesk.com/hc/en-us/articles/27636134600987-SevenRooms-Integration |
| **OpenTable + Square** | Gost sedne: otvara se račun, depozit se prenosi | Poslednji kurs: piće, predjelo, glavno, desert. Naziv stola mora da se poklapa i ima najviše 4 znaka. | https://squareup.com/help/us/en/article/7878-opentable-and-square-for-restaurants |
| **ResDiary + Simphony** | Gost sedne: otvara se račun sa imenom, brojem rezervacije i depozitom | Kursevi, plaćeno i zatvoreno. Račun bez rezervacije sam pravi dolazak "sa ulice". | https://help-resdiary.theaccessgroup.com/en/articles/15011193-learn-about-simphony-pos-with-resdiary |
| **Eat App** | `seated`, promena stola, izmena rezervacije | Račun: open, closed, cheque_dropped, voided. Isti `order_id` kroz sve izmene. | https://restaurant.eatapp.co/knowledge/partner-guide-how-to-integrate-eat-apps-2-way-pos-sync |

**Pouke iz prakse**

- Premeštanje stola je najslabija tačka. Kod ResDiary i Simphony se ne prenosi automatski, pa osoblje radi dvostruki posao (izvor u tabeli).
- Lozinka za Simphony API ističe na 60 dana i tada veza stane (izvor u tabeli). Naš ključ zato treba da upozori pre isteka.
- Status se menja samo unapred. Isto pravilo predlaže i OpenResto, uz to da odluka osoblja ima prednost nad kasom, a otkaz i nedolazak ostaju ručni: https://github.com/karanshukla/openresto/issues/459

**[NIJE POTVRĐENO]**

- Pun spisak OpenTable statusa ("check dropped", "bussing" i slično). Strana postoji, ali se sadržaj ne učitava: https://support.opentable.com/s/article/Understanding-statuses-in-GuestCenter?language=en_US
- Resy: naslov strane potvrđuje automatski status kursa iz kase, ali sadržaj nije dostupan: https://helpdesk.resy.com/en_us/pos-integration-automatic-course-status-BkqVQL0n
- Tock nije obrađen.

---

## 4. Obrasci pouzdanosti

| Obrazac | Šta kažu izvori | Šta radimo mi [PREPORUKA] |
|---|---|---|
| **Potpis** | Standard Webhooks: HMAC-SHA256 nad identifikatorom, vremenom i sirovim telom (https://raw.githubusercontent.com/standard-webhooks/standard-webhooks/main/spec/standard-webhooks.md). Simphony takođe potpisuje sirovo telo. | Koristiti Standard Webhooks bez izmena, sa sačuvanim sirovim telom zahteva u NestJS-u i poređenjem u konstantnom vremenu. |
| **Zaštita od ponovnog slanja** | Standard traži toleranciju vremena, ali ne daje broj. | 5 minuta. Uz grešku vratiti vreme servera da kasa ispravi sat. |
| **Zamena ključa** | Period sa dva važeća potpisa (isti standard). | Stari ključ važi još 7 dana, upozorenje 14 dana pre isteka. |
| **Jednokratna obrada** | Isti `webhook-id` kroz sva ponavljanja. Primer u standardu ga pamti oko 5 minuta. | Pamtiti u Postgres-u 7 dana sa jedinstvenim ključem. Pet minuta je premalo kad ponavljanja traju danima. |
| **Ponavljanje** | Standard: od odmah do 24 h razmaka, ukupno oko 75 h, sa slučajnim odstupanjem. Poster: 15 puta za dva dana. Simphony: nijednom. | Za status stola brzo ponavljanje: 1, 2, 5, 10, 30, 60 s, pa na 5 minuta. Posle 30 minuta stara poruka više ne vredi, tada važi samo celo stanje. |
| **Kodovi odgovora** | 410 znači ugasi adresu, 429/502/504 uspori, preusmerenje je greška, rok 15 do 30 s (isti standard). | Isto, uz naš rok od 10 s. Poruku prvo upisati, vratiti 202, pa obraditi. |
| **Redosled** | Standard ga ne pokriva. Lightspeed šalje `sequenceId`. | `orderVersion` po računu i `seq` po kasi. Sve što nije novije od poslednjeg se preskače, uz odgovor 200. |
| **Celo stanje umesto razlike** | Toast šalje celu porudžbinu. | Svaki događaj nosi celo stanje računa, bez "dodato je 1 piće". Izgubljena poruka se tako sama popravi sledećom. |
| **Outbox** | Nije nađen zvaničan izvor među pregledanim. | Obe strane u istoj transakciji upisuju promenu i poruku, a poseban radnik šalje. |
| **Provera veze** | Simphony ima posebnu operaciju za to. | Na 30 s. Posle 90 s bez javljanja "kasa nije povezana". |
| **Poređenje celog stanja** | TableCheck preporučuje povremenu proveru usklađenosti stolova. SevenRooms povlači na 30 s. | Na 10 minuta, pri pokretanju i posle svakog prekida. |
| **Lokal iza rutera** | OpenResto: mnogi lokali nisu dostupni sa interneta, pa je povlačenje neophodno. | Kasa uvek sama otvara vezu ka nama. Nikada ne tražiti otvaranje porta u kafiću. |

---

## 5. Predlog ugovora za Table Flow konektor [PREPORUKA]

### 5.1 Tok

```
KASA / AGENT U LOKALU                         TABLE FLOW
  outbox --- POST /v1/pos/events ----------->  inbox -> obrada -> Socket.IO (sto crven)
  <--------- WebSocket "nova komanda" -------  outbox (rezervacija, otkaz, oslobađanje)
  --- GET /v1/pos/commands?after=... ------->  rezervni put, na 30 s
  --- PUT /v1/pos/snapshot ----------------->  na 10 min, pri startu, posle prekida
  --- POST /v1/pos/heartbeat --------------->  na 30 s, vraća vreme servera
```

Sve veze pokreće kasa. WebSocket samo javlja da ima novosti, a podaci se uvek preuzimaju kroz HTTP. Isti kod tada radi i kad WebSocket ne radi.

### 5.2 Operacije

| Operacija | Svrha | Uzor |
|---|---|---|
| `GET /v1/pos/tables` i `PUT /v1/pos/table-mappings` | Povezivanje stola iz kase sa našim stolom | TableCheck, Deliverect |
| `POST /v1/pos/events` | Račun otvoren, izmenjen, premešten, naplaćen, zatvoren, storniran | Lightspeed, Eat App |
| `PUT /v1/pos/tables/{ref}/status` | Samo status, za kase bez podataka o računu | TableCheck |
| `PUT /v1/pos/snapshot` | Svi trenutno otvoreni računi | naše |
| `GET /v1/pos/commands?after={cursor}` i `POST /v1/pos/commands/{id}/ack` | Blokade i oslobađanja za kasu | Tyro, TableCheck |
| `GET /v1/pos/reservations?from&to` | Učitavanje rezervacija unapred, za rad bez interneta | TableCheck |
| `POST /v1/pos/reservations/verify-code` | Provera koda gosta; uspeh prebacuje u SEATED | naše |
| `POST /v1/pos/heartbeat` | Veza, verzija agenta, vreme servera | Simphony |

### 5.3 Događaj iz kase

```json
{
  "id": "evt_01J...",
  "type": "order.opened",
  "seq": 1842,
  "occurredAt": "2026-12-26T18:04:11.220Z",
  "terminalId": "kasa-1",
  "order": {
    "ref": "2026-004512",
    "version": 1,
    "status": "open",
    "tableRef": "B12",
    "openedAt": "2026-12-26T18:04:11.220Z",
    "closedAt": null,
    "guestCount": null,
    "reservationId": null,
    "originOrderRef": null
  }
}
```

- Zaglavlja: `webhook-id`, `webhook-timestamp`, `webhook-signature`, uz `Authorization: Bearer <ključ lokala>`.
- Tipovi: `order.opened`, `order.updated`, `order.moved`, `order.bill_requested`, `order.paid`, `order.closed`, `order.voided`.
- `originOrderRef` pokriva podelu računa, kao kod Lightspeed-a.
- Iznosi i artikli nisu potrebni da bi sto pocrveneo. **Ne slati ih u prvoj verziji**, jer manje poslovnih podataka znači lakši pristanak vlasnika lokala.

### 5.4 Prevod statusa

| Iz kase | Sto u Table Flow | Rezervacija |
|---|---|---|
| prvi otvoren račun | OCCUPIED (crveno) | SEATED samo ako je kod potvrđen ili je osoblje vezalo račun |
| račun odštampan | OCCUPIED, oznaka "uskoro slobodan" | bez promene |
| plaćeno | OCCUPIED dok se račun ne zatvori | bez promene |
| **zatvoren poslednji račun** za sto | FREE ili RESERVED ako sledi termin | COMPLETED |
| premešten | stari sto slobodan, novi crven | menja se sto |
| storniran, bez drugih računa | FREE | CONFIRMED ostaje; ako je već SEATED, odlučuje osoblje |

Više računa na jednom stolu je normalno. Sto se oslobađa tek kad se zatvori poslednji.

**Mana za kafiće:** gost često plati pa ostane da sedi, a neke kase zatvaraju račun posle svake ture. Predlog je podešavanje po lokalu: osloboditi odmah, posle X minuta ili ručno.

### 5.5 Komande ka kasi

- `table.block`: rezervacija, sto, od, do, ime, broj gostiju, `version`.
- `table.release`: razlog (otkazano, nije došao, isteklo).
- `table.block_updated`: promena termina ili stola.
- Kasa potvrđuje svaku komandu. Bez potvrde u 60 s osoblje u aplikaciji vidi "kasa još nije preuzela rezervaciju".
- **Blokada nosi vreme isteka** (početak + 15 minuta, po odluci vlasnika). Kasa je tada sama skida i bez interneta.

### 5.6 Kod gosta

- 6 cifara, važi samo za taj lokal i termin. U bazi čuvati HMAC koda, ne sam kod.
- Najviše 5 pokušaja po rezervaciji i ograničenje po kasi.
- Bez interneta: agent ima unapred preuzete heševe za taj dan. Pošto se 6 cifara iz heša lako pogodi, heš mora da bude vezan za tajnu lokala.
- Uvek postoji dugme "preskoči kod, uz razlog", sa zapisom ko je to uradio. Konobar ne sme da ostane blokiran zbog programa.

### 5.7 Sukobi

1. **Kasa je u pravu za to šta se dešava sada, Table Flow za to šta je zakazano.**
2. Događaj iz kase se nikada ne odbija zbog rezervacije. Upiše se i prikaže upozorenje: "Sto 5 je zauzet, a rezervacija je u 19:00".
3. Konobar otvara račun na blokiranom stolu: kasa traži kod, drugi sto ili svesno preskakanje.
4. Odluka osoblja ima prednost nad automatikom.
5. Status ide samo unapred.

### 5.8 Prekid veze

- Posle 90 s bez javljanja mapa pokazuje "podaci od 18:04". **Sto se ne prebacuje u zeleno** samo zato što kasa ćuti.
- Onlajn rezervacije tada mogu da nastave, osim za "odmah" i naredni sat, jer se to stanje ne vidi.
- Celo stanje nosi vreme i poslednji `seq`. Zatvaraju se samo računi kojih nema na spisku i koji su otvoreni pre njega. Tako se ne obriše račun otvoren u istom trenutku.
- Vreme sa kase služi samo za prikaz, a redosled određuju `seq` i `version`.

### 5.9 Provere pre puštanja

1. Isti događaj poslat 5 puta daje jednu promenu.
2. `closed` stigne pre `opened`: sto ostaje slobodan.
3. Prekid interneta 20 minuta uz 10 računa: posle povratka stanje je tačno.
4. Sat na kasi pomeren 2 sata.
5. Dva konobara istovremeno otvaraju račun na istom stolu.
6. Rezervacija i otvaranje računa u istoj sekundi.
7. Pogrešan potpis, istekao ključ, zamena ključa.
8. Podela računa i premeštanje stola.

---

## 6. Šta to znači za postojeći kod

Provereno u `/home/claude/jankovich66/table-flow-saas/backend`.

1. **`WALK_IN` rezervacija nije dovoljna za zauzeće iz kase.**
   - Baza ima ograničenje `reservation_no_overlap`, koje zabranjuje preklapanje za HELD, CONFIRMED, SEATED i WALK_IN na istom stolu (migracija `20261225194429_floor_fixtures_and_staff_deactivation`).
   - Podrazumevano trajanje je 120 minuta. Ako kasa otvori račun u 18:00, a rezervacija je u 19:00, upis bi pao i sto **ne bi pocrveneo**.
   - Predlog: posebna tabela `TableOccupancy` (sto, račun iz kase, otvoren, zatvoren, izvor), koju `computeTableState` spaja sa rezervacijama. Otvoreno zauzeće nema unapred poznat kraj.
2. **`tableNumber` je ceo broj**, a kase imaju oznake kao "B12" ili "Bašta 3". Potrebna je tabela mapiranja sa tekstualnom oznakom iz kase. To je i bolje od pravila "nazivi moraju da budu isti", koje traže TableCheck i OpenTable.
3. **Otvaranje iz kase ne sme da prolazi provere radnog vremena i kapaciteta** koje važe za rezervacije, jer je to činjenica, a ne zahtev.
4. Nove tabele: `PosConnection`, `PosTableMapping`, `PosInboxEvent`, `PosOutboxCommand`, `TableOccupancy`.

---

## 7. Kasa otvorenog koda kao uzor

| Program | Licenca | Procena |
|---|---|---|
| **Odoo (POS modul)** | LGPL v3 (https://opensource.com/tools/point-of-sale) | **Prvi izbor za učenje.** Restoranski deo ima spratove i stolove [NIJE POTVRĐENO u ovom istraživanju, GitHub strana nije mogla da se čita]. |
| **SambaPOS 3** | GPL v3; novije verzije su zatvorene (isti izvor) | Pravljen baš za restorane. Dobar za učenje toka sto, račun, status. Verzija 3 je stara grana. |
| **Floreant POS** | [NIJE POTVRĐENO] | Java. Ima raspored stolova [SEKUNDARNO] (https://www.pistack.xyz/posts/2026-06-18-self-hosted-restaurant-pos-ospos-floreant-unicenta/). |
| **uniCenta oPOS** | [NIJE POTVRĐENO] | Java. Isti izvor navodi crtanje sale, spajanje stolova i rezervacije [SEKUNDARNO], što treba proveriti. |
| **Open Source POS (OSPOS)** | MIT (https://opensource.com/tools/point-of-sale) | Najslobodnija potvrđena licenca, ali pre svega za prodavnice. |

**Preporuka**

- **Primer kase napraviti od nule** u istom okruženju kao Table Flow (NestJS i Angular). Tuđi kod ne kopirati.
- Tok stolova učiti iz Odoo-a, a statuse i tok računa iz SambaPOS 3.
- GPL i LGPL nose obaveze ako se njihov kod preuzme i distribuira. Učenje ideja i toka je drugačija stvar od kopiranja koda. Ovo nije pravni savet.
- OpenResto (https://github.com/karanshukla/openresto/issues/459) je rezervacioni sistem otvorenog koda koji rešava isti problem. Vredi pratiti njihov predlog. Licenca nije proverena.

---

## 8. Redosled rada [PREPORUKA]

1. Ugovor iz odeljka 5 i naša primer-kasa kao prvi klijent.
2. Agent za Windows računar u lokalu, koji sam otvara vezu ka nama. Potreban je za sve kase bez API-ja u oblaku.
3. Poster konektor kao prvi pravi spoljni, jer ima javnu dokumentaciju za rezervaciju stola i webhook za porudžbine.
4. iiko/Syrve i r_keeper ako istraživanje domaćeg tržišta pokaže da ih kafići koriste.
5. Lightspeed K-Series tek uz partnerski dogovor.
6. Square, Clover i Loyverse preskočiti dok ne otvore stolove.

---

## 9. Ograničenja istraživanja

- Utrošeno je 60 poziva ka vebu, više od okvirnih 35. Jedanaest je propalo ili vratilo praznu stranu.
- Zabranjeno automatsko čitanje: zvanična iiko dokumentacija i Odoo kod na GitHub-u. Zabrana nije zaobilažena.
- Učitavaju se dinamički, pa nisu pročitani: Lightspeed API referenca, OpenTable i Resy pomoć.
- Nisu obrađeni do kraja: Revel, SumUp/Tiller, Zettle, Lightspeed O-Series, Omnivore/Olo, Chift, Rail i Tock.
- Cene partnerskih programa nisu istraživane.
