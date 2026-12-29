# Aplikacije za rezervaciju stolova: tržište, POS veze i šta Table Flow treba da preuzme

Istraženo 26.12.2026. Svaka činjenica ima izvor pored sebe. Oznake:

- **[N]** = nepotvrđeno: izvor to ne kaže jasno, kontradiktoran je ili stranica nije mogla da se otvori.
- **[Z]** = naš zaključak ili predlog, nije činjenica iz izvora.
- Stranice su čitane automatski (sažetak stranice, ne ručni pregled aplikacije). Nijedna aplikacija nije instalirana ni testirana.
- Obavljeno je 77 pretraga i čitanja stranica, više od planiranih 40, jer pretraga vraća samo naslove pa se svaka stranica morala posebno otvoriti.

---

## 0. Zaključak na jednoj strani

1. **Pronađen je jedan proizvod vrlo blizak ideji: SuiTABLE (Turska).** Ima sopstvenu kasu i API za tuđe kase, a gosti u javnoj aplikaciji vide zauzetost lokala. Nije potvrđeno da otvaranje računa menja boju baš tog stola, niti da gost bira tačan sto na mapi. Detalji u delu 5.
2. **Prva polovina ideje je već dokazana u praksi.** Kod Zenchef + unTill i ResDiary + Simphony, otvaranje računa u kasi samo pravi "walk-in" u sistemu za rezervacije ([Zenchef/unTill](https://help.zenchef.com/hc/en-gb/articles/26350326810909-unTill), [ResDiary/Simphony](https://help-resdiary.theaccessgroup.com/en/articles/15011193-learn-about-simphony-pos-with-resdiary)). Ti sistemi, koliko smo našli, taj podatak ne prikazuju javno kao živu mapu stolova.
3. **U regionu nismo našli nikoga ko spaja sve troje:** javna živa mapa + izbor tačnog stola + veza sa kasom. Najbliži po ideji je hrvatski SeatUp (uživo slobodna mesta u kafićima), ali tamo osoblje ručno ažurira stanje i ima 50+ preuzimanja ([Google Play](https://play.google.com/store/apps/details?id=com.seatup.app&hl=en_US)).
4. **Quandoo se gasi.** Nove rezervacije su prestale 30.9.2026, a sajt i aplikacija nestaju do 31.12.2026 ([Verdict Foodservice](https://www.verdictfoodservice.com/news/quandoo-to-shut-restaurant-booking-platform-by-end-of-2026/)). Pouka: izvoz podataka za lokale treba ponuditi od početka. [Z]
5. **Za kafiće prvo raditi:** povezivanje stolova sa kasom, automatski walk-in iz kase, kod za dolazak, oznaku svežine podatka i "drži mi sto dok stignem". Depoziti, kartica kao garancija i bodovi mogu da čekaju. [Z]

---

## 1. Srbija i region

### 1.1 Srbija

| Aplikacija | Ko stoji iza | Živa danas? | Šta radi | Tačan sto? | Kasa? | Cena |
|---|---|---|---|---|---|---|
| **Espoon** | Nije navedeno | **[N]** Članak je iz maja 2022; espoon.rs nije odgovorio pri proveri 26.12.2026. | Beograd: otvoreni restorani, broj slobodnih mesta, deljenje rezervacije, podsetnik | **Da**, klik na određeni sto pa čekanje potvrde | Ne pominje se | Nije navedena |
| **online-rezervacije.rs** | Filip Ginder | Sajt radi, oznaka 2022; aktivnost **[N]** | Pretraga restorana, muzičke večeri, tvrdi da prikazuje slobodna mesta uživo | **Da** prema tekstu; mapa se ne pominje | Ne pominje se | Gostu besplatno; za lokal nije navedeno |
| **TableStar** | Nije navedeno | **[N]** Bez datuma; slika ukazuje na oko 2021. | Restorani, barovi, splavovi; popusti u određenim terminima; mapa lokala | Ne pominje se | Ne pominje se | Nije navedena |
| **GdeIzaci.com** | Beogradski vodič za izlaske | Forma prima datume od 26.12.2026, ali najnovija vest je iz 2020. | Rezervacija preko forme i telefona | Bira se kategorija sedenja, ne potvrđeno tačan sto | Ne pominje se | Gostu besplatno |
| **Nakafi** | Nije jasno navedeno | Sajt radi | Samo otkrivanje lokala u blizini, ocene, poruke | Nema rezervacija | Ne | Nije navedena |
| **Exclusive Lounge Caffe** (kod na GitHub-u) | GitHub nalog "grabator", rešenje za jedan kafić | **[N]** datum poslednje izmene nije vidljiv | Mapa sale, admin potvrđuje, Telegram obaveštenja, WhatsApp/Viber, otkazivanje preko bezbednog linka | **Da, na mapi** | Ne pominje se | Rešenje za jedan lokal |
| **Adspire** (Niš) | Đorđe Mladenović | Sajt radi | Softver po meri; stoji pored postojeće kase i povlači prodaju ako kasa ume da izveze | Deo sale, ne sto | Delimično, uvoz iz kase | Po ponudi |
| **Zeus Manager** | Nije jasno; kontakt je španski broj | Sajt radi, ima srpsku verziju | Plan sale, boje statusa uživo, automatska dodela stola | Ne pominje se za gosta | **[N]** | Promo 39,90 EUR/mes. za HR + rezervacije |

Izvori: [Espoon](https://www.citymagazin.rs/espoon-nova-aplikacija-za-online-rezervacije/), [online-rezervacije.rs](https://online-rezervacije.rs/), [TableStar](https://www.kudaveceras.rs/vesti/4514/tablestar), [GdeIzaci](https://www.gdeizaci.com/en/online-reservations), [Nakafi](https://nakafi.info/), [Exclusive Lounge](https://github.com/grabator/exclusive-lounge-caffe-rezervacije), [Adspire](https://adspire.rs/softver-za-restoran-i-kafic), [Zeus Manager](https://zeusmanager.com/sr/reservations/table-management).

Za **Beograd Noću** postoji [stranica na Google Play](https://play.google.com/store/apps/details?id=rs.beogradnocu&hl=en_US), ali nije mogla da se pročita, pa o njoj ne tvrdimo ništa. **[N]**

**Mogući partner za kasu:** Cheers (VIRTEV d.o.o, Niš) je kasa za ugostiteljstvo sa planom stolova, statusom stolova uživo i ESIR podrškom; stranica ne pominje ni rezervacije ni API ([cheers.rs](https://cheers.rs/proizvodi/restoran)). Njima rezervacije verovatno nedostaju, pa je razgovor o partnerstvu logičan. [Z]

### 1.2 Hrvatska (najživlje tržište u regionu)

| Aplikacija | Ko / stanje | Šta radi | Tačan sto? | Kasa? | Cena |
|---|---|---|---|---|---|
| **SeatUp** | SeatUp Labs (Luka Aračić); ažurirano 9.4.2026; 50+ preuzimanja | Uživo prikazuje kafiće sa slobodnim stolovima, filter "ima mesta", obaveštenje kada se pun kafić oslobodi | Ne pominje se | **Ne pominje se**; osoblje ručno ažurira kroz panel | Nije navedena |
| **Book Me A Table** | Split; stranica menjana 20.12.2026. | Web, Google dugme, Instagram, Facebook; podsetnici; blokiranje termina; zone sale | Ne, bira se termin i broj osoba | Ne pominje se | 50 EUR + PDV/mes., prvi mesec besplatan, pauza kad je zatvoreno |
| **Pikni** | Hrvoje Buljan; aktivno 2026. | Živi plan sale za osoblje, lista čekanja, istorija gostiju, odgovori na recenzije | Ne pominje se za gosta | Samo CSV izvoz | 89,99 / 149,99 / 249,99 EUR + PDV/mes. |
| **Table Joe** | Firma nije navedena; članak od 27.11.2025. | Mobilna aplikacija, 20+ gradova, bodovi, happy hour | Ne pominje se | Ne pominje se | Bez pretplate, plaća se po rezultatu; iznos nije naveden |
| **Taskora** | Kutina | Kasa + zahtevi za rezervaciju u istom programu; vlasnik potvrđuje, gost dobija mejl | Ne pominje se | **Sopstvena kasa** | Pretplata, iznos na posebnoj stranici |

Izvori: [SeatUp](https://play.google.com/store/apps/details?id=com.seatup.app&hl=en_US), [Book Me A Table](https://b2b.bookmeatable.com/), [Pikni](https://pikni.hr/en), [Table Joe](https://dalmatinskiportal.hr/table-joe-jednostavnije-za-restorane-bolje-za-goste), [Taskora](https://taskora.biz/program-za-restoran).

U pretrazi su se pojavili i [FoodApp](https://foodapp.hr/), [Bookler](https://www.bookler.online/hr/restaurant-reservation-software-croatia), [iq-rest](https://iq-rest.com/hr/reservations) i [RestoPlatform](https://restoplatform.com/hr/). Nisu otvarani, pa njihove funkcije nisu proverene. **[N]**

### 1.3 Bosna i Hercegovina, Crna Gora, Severna Makedonija, Slovenija

- **Rezz (Banja Luka):** rezervacije u klubovima, restoranima i kafićima; gost bira sto; oznaka 2026. Veza sa kasom, zaštita od nedolaska i cena se ne pominju ([rezz.ba](https://rezz.ba/)).
- **FoodBooking.ba:** postoji [stranica o rezervacijama stolova](https://foodbooking.ba/rezervacije-stolova/), ali nije mogla da se otvori. **[N]**
- **Rezervacija (LeftJoin, Brčko):** aplikacija za termine kod usluga i osoblja, ne za stolove ([App Store](https://apps.apple.com/py/app/rezervacija/id1616344992)).
- **Foodbook.me (Podgorica):** besplatna rezervacija za goste, filter sa 24 crnogorska grada, oznaka 2018-2026. Tačan sto, kasa i cena za lokale se ne pominju ([foodbook.me](https://foodbook.me/rezervacije)).
- **Severna Makedonija:** jedna kombinovana pretraga nije dala lokalnu aplikaciju za stolove. To nije dokaz da ne postoji. **[N]**
- **Slovenija:** pretraga je vratila prevedene stranice stranih alata ([Anolla](https://anolla.com/sl/programska-oprema-za-upravljanje-miz), [Odoo](https://www.odoo.com/sl_SI/industries/restaurant)), ne lokalnu aplikaciju. Nisu detaljno proveravane. **[N]**

### 1.4 Šta region govori [Z]

- Izbor tačnog stola postoji (Espoon, online-rezervacije.rs, Rezz, Exclusive Lounge), pa sam po sebi **nije** dovoljna razlika.
- Veza sa kasom i javna zauzetost iz kase su prazan prostor.
- Aplikacije se pojave pa utihnu (Espoon i TableStar nemaju svež trag). Verovatan razlog je da osoblje mora ručno da održava stanje. Kasa kao izvor istine rešava baš to.
- Cenovni orijentir za region je 40 do 90 EUR mesečno. Za kafić je i to mnogo; vidi 4.4.

---

## 2. Globalni lideri i izazivači

### 2.1 Pregled

| Sistem | Najjača strana | Veza sa kasom i smer | Zaštita od nedolaska | Cena |
|---|---|---|---|---|
| **OpenTable** | Najveća mreža gostiju | Status stola se sinhronizuje sa Toast kasom uživo; depozit se sam prenosi na račun. Smer walk-in gostiju **[N]** | Depoziti, popuna sa liste čekanja | 149 / 299 / 499 USD mes. + 1 do 1,50 USD po gostu iz mreže |
| **Resy** | Fiksna cena, gosti sa Amex karticama | Uključena u paket | "Notify" kad se sto oslobodi | 289 / 459 USD mes. |
| **Tock** (sada Resy paketi) | Plaćanje unapred, večere sa kartom | Samo Premium | Depozit, zadržavanje na kartici, plaćanje unapred | 289 / 459 USD mes. + 3% / 2% na uplate |
| **SevenRooms** | Baza gostiju, 100+ integracija | Toast, Square, Lightspeed, NCR; **dvosmerno** | Obaveštavanje liste čekanja | Nije javna; konkurent navodi 500+ USD |
| **TheFork** | Publika u Evropi, 11 zemalja | Zavisi od tržišta | Kartica, zavisno od paketa | Nije javna; pretplata + provizija po gostu, procene 1,50 do 4 EUR |
| **ResDiary** | Rezervacije pod brendom lokala, AI procena rizika nedolaska | Plaćeni dodatak; Simphony **dvosmerno** | AI rizik, depoziti | 109 do 295 GBP mes. |
| **Eat App** | Besplatno do 100 gostiju mesečno | Dodatak 39 USD/mes., uključeno u Pro | Depozit, WhatsApp/SMS podsetnik, lista čekanja | 0 / 99 / 199 / 389 USD mes. |
| **Zenchef** (Formitable je po našem saznanju u istoj grupi **[N]**) | Mnogo kasa; QR prijava na ulazu | unTill, Lightspeed i druge; **dvosmerno uz ograničenja** | **[N]** | **[N]** |
| **Tableo** | Besplatna početna verzija; izlazak na špansko tržište | Agora: **dvosmerno**, i walk-in iz kase | Depoziti | **[N]**, ima besplatnu verziju |
| **CoverManager** | Bez provizije na direktne rezervacije | Square: seli goste i otvara račun u kasi, statusi uživo | Zavisi od paketa | Nije javna |
| **resOS** | Besplatno do 25 rezervacija mesečno | Malo integracija, broj raste | SMS podsetnici, lista čekanja kao dodatak | 0 / 45 / 85 / 125 EUR mes. |
| **Hostme** | Fiksna cena, neograničen SMS/WhatsApp | Samo najviši paket | Depozit i naknada za otkazivanje | 109 / 169 USD mes. |
| **Yelp Guest Manager** | Lista čekanja i Yelp publika | Toast i druge od paketa Plus | Kartica, bez depozita | 159 / 349 USD mes. |
| **Tablein** | Sve funkcije u jednom paketu | Nije navedena | Plaćanje unapred | Nije javna |
| **Tablz** | Gost bira tačan sto u 3D prikazu i **doplaćuje za bolji** | Radi povrh OpenTable, SevenRooms, Tock, Resy; kasa se ne pominje | Ne pominje se | 0 USD + deo naknade, ili 249 USD/mes. |
| **RAYN** | Izbor tačnog stola u 3D na živom planu | Kasa nije imenovana | Pravila po stolu | Bez cene na stranici |
| **Quandoo** | **Ugašen** | - | - | - |

Izvori: cene, zaštita i opis za OpenTable, Resy, Tock, SevenRooms, TheFork, ResDiary, Eat App, resOS, Hostme, Yelp i Tablein su iz [uporednog teksta Eat App-a](https://restaurant.eatapp.co/blog/online-restaurant-reservation-systems) (**autor je i učesnik u poređenju**). OpenTable + Toast: [OpenTable](https://www.opentable.com/restaurant-solutions/toast-opentable-better-together/). SevenRooms cena i resOS integracije: [sajt kojim upravlja resOS](https://restaurantbookingsystem.com/compare/reservation-systems/) (**pristrasno**). TheFork i CoverManager: [MesaManager](https://www.mesamanager.es/covermanager-vs-thefork-vs-mesamanager) (**konkurent**). CoverManager + Square: [Square pomoć](https://squareup.com/help/es/es/article/8572-integrate-covermanager-with-square). Tableo: [Tableo + Agora](https://tableo.com/news/integration-with-agora-pos/). Tablz: [cenovnik](https://www.tablz.com/pricing). RAYN: [izbor stola](https://www.rayn-co.com/restaurant-table-selection-software). Quandoo: [Verdict](https://www.verdictfoodservice.com/news/quandoo-to-shut-restaurant-booking-platform-by-end-of-2026/).

**Nije uspelo da se proveri:** Superb, Mozrest i Formitable. Traženi su, ali nismo otvorili pouzdan izvor sa cenom i smerom veze sa kasom, pa o njima ne tvrdimo ništa. **[N]**

### 2.2 Kako veza sa kasom zaista radi (najvrednije za naš dizajn)

| Događaj | Kako to rade drugi |
|---|---|
| **Konobar otvori račun, nema rezervacije** | Pravi se walk-in: [Zenchef/unTill](https://help.zenchef.com/hc/en-gb/articles/26350326810909-unTill), [ResDiary/Simphony](https://help-resdiary.theaccessgroup.com/en/articles/15011193-learn-about-simphony-pos-with-resdiary), [Tableo/Agora](https://tableo.com/news/integration-with-agora-pos/) |
| **Otvori račun, a sto ima rezervaciju** | unTill pokaže obaveštenje; konobar prihvati i rezervacija postaje "seated". Ne prijavljuje se sama ([izvor](https://help.zenchef.com/hc/en-gb/articles/26350326810909-unTill)). **Tu prirodno ide naš kod.** [Z] |
| **Gost smešten u aplikaciji** | Kasa sama otvara račun: [SevenRooms/Lightspeed](https://k-series-support.lightspeedhq.com/hc/en-us/articles/23105693114651-Setting-up-the-SevenRooms-integration) (ne duplira ako već postoji), [CoverManager/Square](https://squareup.com/help/es/es/article/8572-integrate-covermanager-with-square) |
| **Račun plaćen** | Rezervacija se završava; kod unTill ponovno otvaranje računa vraća i rezervaciju ([izvor](https://help.zenchef.com/hc/en-gb/articles/26350326810909-unTill)). Kod Lightspeed + Zenchef to oslobađa sto ([izvor](https://k-series-support.lightspeedhq.com/hc/en-us/articles/36524136871707-Setting-up-and-using-the-Zenchef-integration)) |
| **Koliko često** | SevenRooms povlači iznos računa na oko 30 sekundi ([izvor](https://k-series-support.lightspeedhq.com/hc/en-us/articles/23105693114651-Setting-up-the-SevenRooms-integration)). Interval od 10 minuta je dakle rezerva, ne cilj. [Z] |

**Poznate zamke, da ih ne ponovimo:**

1. **Imena stolova moraju biti ista u oba sistema** (Square, Zenchef). Kod nas: tabela za povezivanje "sto u kasi = sto u aplikaciji", ne poređenje imena. [Z]
2. **Premeštanje gostiju lomi vezu.** Simphony ne ume da prebaci račun preko API-ja, a premeštanje računa u kasi ne pomera rezervaciju ([ResDiary](https://help-resdiary.theaccessgroup.com/en/articles/15011193-learn-about-simphony-pos-with-resdiary)). Nama treba poseban događaj "sto premešten".
3. **Spojeni stolovi** iz unTill se ne prenose u Zenchef ([izvor](https://help.zenchef.com/hc/en-gb/articles/26350326810909-unTill)).
4. **Lozinka za API ističe na 60 dana** i veza tiho stane ([ResDiary](https://help-resdiary.theaccessgroup.com/en/articles/15011193-learn-about-simphony-pos-with-resdiary)). Nama treba vidljiv indikator "kasa povezana / nije".
5. **Dokumentacija ume da protivreči sama sebi:** Lightspeed stranica na jednom mestu kaže da se walk-in prenosi, na drugom da ne ([izvor](https://k-series-support.lightspeedhq.com/hc/en-us/articles/36524136871707-Setting-up-and-using-the-Zenchef-integration)). Svaku kasu testirati uživo.

**Dobar otvoren uzor:** predlog u projektu OpenResto. Prvo potpisani webhook-ovi (HMAC-SHA256) sa ponavljanjem oko 48 sati, zatim konektori koji samo čitaju iz kase. Kasa je vlasnik računa, aplikacija vlasnik rezervacija, ručna izmena osoblja ima prednost, a pad veze nikad ne blokira rad ([GitHub](https://github.com/karanshukla/openresto/issues/459)). To je predlog, ne gotova funkcija.

### 2.3 Kako se gost identifikuje na ulazu

- **Zenchef Fast Check-In:** gost pokaže QR iz mejla ili novčanika na telefonu, osoblje skenira i jednim dodirom ga smesti. Radi samo sat pre i sat posle termina, a kod za drugi datum ili lokal javlja grešku ([izvor](https://help.zenchef.com/hc/en-gb/articles/26876699331357-In-App-Fast-Check-In)).
- **ResDiary:** broj rezervacije se ispisuje na računu u Simphony kasi ([izvor](https://help-resdiary.theaccessgroup.com/en/articles/15011193-learn-about-simphony-pos-with-resdiary)).
- **SevenRooms:** ime, broj osoba i napomene vide se u kasi, a sto dobija oznaku *R* ([izvor](https://k-series-support.lightspeedhq.com/hc/en-us/articles/23105693114651-Setting-up-the-SevenRooms-integration)).
- Kod koji **konobar kuca u kasu** nismo našli ni kod jednog pregledanog sistema. Dakle to bi bila naša posebnost, ali bez uzora čije greške možemo da učimo. [Z]

---

## 3. Na šta se korisnici žale

**Ograničenje:** pregledane su Capterra stranice za OpenTable i SevenRooms i jedna Trustpilot stranica za TheFork. Trustpilot za Quandoo nije dozvolio čitanje, a pretraga nije vratila upotrebljive Reddit teme. **Direktne žalbe na duple rezervacije na tim stranicama nismo našli.** Uzorak je mali.

| Tema | Šta kažu | Pouka za Table Flow [Z] |
|---|---|---|
| **Rezervacija nije stigla do lokala** | Gost navodi dve rezervacije koje restoran nikada nije dobio (19.7.2026); drugi saznaje da lokal uopšte ne prima rezervacije ([Trustpilot, TheFork](https://ca.trustpilot.com/review/thefork.com?page=6)) | Prikazati gostu "lokal je primio rezervaciju" tek kad kasa ili osoblje to potvrdi |
| **Rezervisan sto nije spreman** | Dugo čekanje u gužvi uprkos rezervaciji ([isto](https://ca.trustpilot.com/review/thefork.com?page=6)) | Kasa upozorava konobara pre termina da je sto rezervisan |
| **Cena i naknada po gostu** | Najčešća zamerka za OpenTable; navode se 2 GBP po gostu povrh pretplate i doplate za integracije ([Capterra](https://www.capterra.com/p/17313/OpenTable-for-Restaurants/reviews/)) | Bez provizije po gostu |
| **Platforma preuzima gosta** | Vlasnik posle skoro 20 godina odlazi jer stalni gosti prelaze na aplikaciju platforme ([isto](https://www.capterra.com/p/17313/OpenTable-for-Restaurants/reviews/)) | Gosti i podaci pripadaju lokalu; izvoz jednim klikom |
| **Kasa nije podržana** | Više korisnika SevenRooms ne može da poveže svoju kasu; jedan zato plaća i OpenTable ([Capterra](https://www.capterra.com/p/165480/SevenRooms/reviews/)) | Opšti konektor za kase bez API-ja, ne samo za velike |
| **Sistem greši oko raspoloživosti** | Tvrdi da su stolovi prebukirani kad nisu; preklapanje smena ([isto](https://www.capterra.com/p/165480/SevenRooms/reviews/)) | Uvek jasno pokazati zašto je sto zauzet: rezervacija, kasa ili ručno |
| **Zaostali prikaz** | Web verzija posle neaktivnosti stane dok se ponovo ne učita (2021, [Capterra](https://www.capterra.com/p/17313/OpenTable-for-Restaurants/reviews/)) | Vidljivo "osveženo pre X s" i samostalno ponovno povezivanje |
| **"Duh" stolovi** | Sto ostaje zauzet i kad je račun zatvoren; navodi se kašnjenje 8 do 12 minuta ([Restaurant Tables](https://restaurantstables.com/blog/table-management-pos-integration.html)). **Izvor prodaje kasu, brojke nisu proverljive.** | Automatska provera stolova bez aktivnosti |

---

## 4. Šta da preuzmemo, po prioritetu, za KAFIĆE

Napor: **S** = jedan modul, **M** = više modula i izmena baze, **L** = nov podsistem ili zavisnost od treće strane. Procene su naše [Z], na osnovu uvida u kod: Table Flow već ima tip lokala `CAFE`, režim `LIVE_ONLY`, walk-in, statuse `SEATED` i `NO_SHOW`, držanje stola 5 minuta i osvežavanje uživo.

### 4.1 Prvi talas: bez ovoga ideja ne radi

| # | Element | Uzor | Napor | Uticaj |
|---|---|---|---|---|
| 1 | **Povezivanje stolova** kasa ↔ aplikacija, po ID-u | Obrnuta pouka iz Square i Zenchef | S | Vrlo visok |
| 2 | **Račun otvoren = sto crven**, automatski walk-in | Zenchef/unTill, ResDiary, Tableo | M | Vrlo visok |
| 3 | **Kod za dolazak u kasi:** ako sto ima rezervaciju, kasa pita za kod; tačan kod = `SEATED` | unTill obaveštenje + Zenchef QR | M | Vrlo visok |
| 4 | **Svežina podatka:** "uživo", "pre 4 min", "kasa nije povezana" | Pouka iz SuiTABLE i zaostalih prikaza | S | Visok |
| 5 | **Ručna izmena ima prednost; pad kase ne blokira rad** | OpenResto | S | Visok |
| 6 | **Potpisani događaji sa ponavljanjem**, bez dupliranja | OpenResto | M | Visok |

### 4.2 Drugi talas: ono što kafiću donosi goste

| # | Element | Uzor | Napor | Uticaj |
|---|---|---|---|---|
| 7 | **"Drži mi sto dok stignem"**, 15 do 20 minuta, bez klasične rezervacije | VACAN AutoKeep, do 20 minuta unapred ([izvor](https://corp.vacan.com/restaurant/)) | S | Vrlo visok |
| 8 | **"Javi mi kad se oslobodi"** | SeatUp, SuiTABLE, Resy Notify | M | Visok |
| 9 | **"Slobodno sada"** na listi lokala, sa brojem stolova | SeatUp | S | Visok |
| 10 | **Tri nivoa gužve** (ima mesta / gužva / puno) za lokale bez kase, jednim dodirom | VACAN dugme u Segafredo kafićima, Tokio ([izvor](https://prtimes.com/main/html/rd/p/000000099.000018933.html)) | S | Visok, najlakši ulazak u lokal |
| 11 | **Potvrda pred termin:** poruka oko sat ranije "dolaziš li?", inače se sto oslobađa | Pikni traži potvrdu 24 h ranije i oslobađa posle 4 h bez odgovora ([izvor](https://pikni.hr/en)); za kafić skratiti | M | Srednji do visok |
| 12 | **Otkazivanje jednim klikom iz poruke** | Exclusive Lounge | S | Srednji |
| 13 | **Telegram/Viber obaveštenje osoblju** | Exclusive Lounge | S | Srednji |

### 4.3 Treći talas: kada bude podataka

| # | Element | Uzor | Napor | Uticaj |
|---|---|---|---|---|
| 14 | Procena kada se sto oslobađa | SuiTABLE ([izvor](https://blog.suitableyemek.com/2025/06/suitable-pos-ile-kafe-ve-restoran.html)) | L | Srednji |
| 15 | Google dugme "Rezerviši" | Book Me A Table ([izvor](https://b2b.bookmeatable.com/)) | L | Srednji do visok |
| 16 | QR kod uz brojčani kod | Zenchef | S | Srednji |
| 17 | Kartica kao garancija, samo za proslave i velike grupe | Book Me A Table | L | Nizak za kafić |

### 4.4 Kafić nije restoran: šta to menja [Z]

- **Podrazumevanih 120 minuta je predugo za kafu.** Predlog je 60 do 90 minuta za `CAFE`; pravu vrednost uzeti iz stvarnih podataka kase.
- **Plaćeno ne znači otišlo.** U kafiću se često plati odmah pa se sedi dalje. Zato "račun zatvoren" ne treba odmah da pozeleni sto: preporučujemo prelazno stanje "uskoro slobodan" na 5 do 10 minuta, uz dugme "sto je slobodan", a nova porudžbina ga vraća na crveno.
- **Sto može biti zauzet pre prvog pića.** Između sedanja i porudžbine aplikacija greši. Rešenje je dugme "gosti seli" u kasi, a tek onda prvo piće.
- **Zaboravljen račun drži sto crvenim.** Posle npr. 3 h bez nove stavke pitati konobara.
- **Ne blokirati sto predugo unapred.** U kasi rezervisan sto pokazati žuto 15 do 30 minuta pre termina, inače lokal gubi walk-in goste.
- **Cena:** za lokal sa malim računima koristiti fiksnu nisku pretplatu bez provizije po gostu. Orijentiri: resOS je besplatan do 25 rezervacija, MesaManager počinje od 20 EUR, Book Me A Table košta 50 EUR.

### 4.5 Popularne funkcije koje NE odgovaraju kafićima [Z]

| Funkcija | Ko je ima | Zašto ne |
|---|---|---|
| Depozit ili kartica za svaku rezervaciju | Tock, OpenTable, Hostme | Vrednost računa je mala, prepreka gostu veća od štete |
| Provizija po gostu | OpenTable, TheFork | 1,50 EUR po osobi pojede zaradu na kafi |
| Prodaja "ulaznica" i plaćanje unapred | Tock | Namenjeno degustacijama |
| Doplata za bolji sto | Tablz | Gost kafića neće platiti; eventualno splav ili klub |
| Status po hodovima (predjelo, glavno, desert) | SevenRooms, ResDiary | Nema hodova; dovoljno je sedi / plaćeno / slobodno |
| Potvrda 24 h ranije | Pikni | Rezervacija u kafiću je najčešće za isti dan |
| Obavezan nalog ili duga forma | Razne | Dovoljni su ime, telefon i kod |
| Detaljni profil gosta i VIP oznake | SevenRooms | Preskupo za održavanje, malo koristi |
| Popusti u praznim terminima i bodovi | TheFork, Table Joe | Tek kad postoji publika; nije prioritet |

---

## 5. Da li neko već radi tačno ovo?

Traženo: **kasa otvori račun → javnost odmah vidi taj sto kao zauzet.**

### Nađeno

**SuiTABLE (Suitable A.Ş, Kocaeli, Turska): najbliže što postoji.**

- Ima sopstvenu kasu, a tuđe kase šalju broj gostiju i zauzetost preko API-ja; gosti besplatno vide zauzetost ([suitable.live](https://suitable.live/en/)).
- Aplikacija prikazuje pune i prazne stolove i javlja kad se neki oslobodi ([suitablepos.com](https://suitablepos.com/suitable-ekosistem), [blog](https://suitable.live/blog/suitable-live-nedir)).
- Rezervacije postoje ([suitable.live](https://suitable.live/suitable-mobile)).
- **Nije potvrđeno:** da li otvaranje računa automatski menja baš taj sto; da li postoji mapa sale; da li gost bira tačan sto; da li postoji kod za dolazak; koliko lokala ga koristi. **[N]**
- **Kontradikcija:** sajt obećava prikaz uživo, a u pitanjima i odgovorima pominje osvežavanje najkasnije na 24 sata ([suitable.live](https://suitable.live/en/)).
- **Pažnja, patenti:** firma tvrdi da su joj rešenja patentirana u Turskoj i međunarodno ([suitablepos.com](https://suitablepos.com/suitable-ekosistem)). Nismo proverili ni postojanje ni obim. Pre ozbiljnog širenja vredi pitati patentnog zastupnika. **[N]**

**Pola rešenja:**

| Proizvod | Kasa → status | Status → javnost | Šta fali |
|---|---|---|---|
| Zenchef, ResDiary, Tableo | Da | Nije nađeno; raspoloživost termina verovatno pada, ali nema javne žive mape **[N]** | Javni prikaz |
| SeatUp (Hrvatska) | Ne, ručno | **Da** | Kasa i tačan sto |
| VACAN (Japan) | Ne pominje se; kamere, senzori ili dugme ([izvor](https://corp.vacan.com/restaurant/)) | **Da**, mapa i ekrani | Kasa i tačan sto |
| Restaurant BOARD + AirREGI (Japan) | Kasa i knjiga rezervacija su povezane; automatski status stola **[N]** | Slobodna mesta se automatski šalju na Hot Pepper Gourmet, brzina nije navedena ([izvor](https://airregi.jp/restaurant-board/function/)) | Potvrda da radi po stolu i uživo |

### Nije nađeno

- Proizvod koji **potvrđeno** spaja sve četiri stvari: račun u kasi, tačan sto na javnoj mapi, rezervaciju koja blokira sto u kasi i kod koji se kuca u kasu.
- Takav proizvod u Srbiji ili regionu.

Ovo **nije dokaz** da ne postoji: pretraga je bila ograničena, a aplikacije nisu testirane.

### Šta to znači [Z]

Ideja je izvodljiva jer svaki deo već negde radi, a kombinacija je u regionu slobodna. Prednost neće biti mapa stolova nego **što jednostavnije povezivanje sa kasama koje kafići već imaju**.

---

## 6. Šta još proveriti

1. Instalirati SuiTABLE i SeatUp i pogledati šta gost stvarno vidi. To odgovara na najveće pitanje iz dela 5.
2. Proveriti u App Store-u da li Espoon i dalje postoji i zašto je stao.
3. Razgovarati sa firmom Cheers (Niš) o pristupu statusu stolova.
4. Pre pregovora sa velikim lokalima proveriti SuiTABLE patente.
5. Izmeriti u jednom kafiću: koliko gosti sede, koliko prođe od sedanja do porudžbine i od plaćanja do odlaska. Od toga zavise svi vremenski pragovi iz 4.4.
