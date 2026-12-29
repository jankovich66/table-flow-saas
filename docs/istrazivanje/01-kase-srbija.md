# Kase u ugostiteljstvu (Srbija i region): šta se koristi i kako da se poveže sa Table Flow

Datum istraživanja: 26.12.2026.

## Kako čitati ovaj dokument

- **[P]** = potvrđeno izvorom. Link stoji pored tvrdnje. Kad je izvor sajt proizvođača, to je tvrdnja proizvođača, ne nezavisna provera.
- **[PP]** = pretpostavka ili naš zaključak. Mora da se proveri pre nego što se na njoj gradi.
- **nepoznato** = pročitana stranica to ne navodi. To ne znači da funkcija ne postoji.
- Stranice su čitane preko alata koji vraća sažetak, ne ceo tekst. Članove zakona pre pravne odluke proveriti u originalu.
- Nezavisni podaci o tržišnom udelu nisu nađeni. Brojevi korisnika su reklamne tvrdnje proizvođača.

## 1. Glavni zaključci

1. Dva proizvoda u izvorima imaju imenovan API: **SKY POS** (REST) i **eBar** (modul „eBar API"). Ni za jedan nije potvrđeno da API daje stanje stolova ili prima rezervacije. To je prvo pitanje za oba proizvođača.
2. Baza je javno navedena samo za **jedan** proizvod: MS POS Restoran, PostgreSQL 8.3. Za sve ostale je nepoznata, pa se univerzalni „čitač baze" ne može planirati unapred.
3. Konektor koji ne prima podatke o prometu i ne izdaje račune, po našem čitanju zakona, nije element fiskalnog uređaja [PP]. Traži se pisana potvrda Poreske uprave.
4. Naša demo kasa **ne sme** da izdaje prave fiskalne račune dok ne dobije odobrenje kao ESIR.
5. Najbliži konkurent je **CloudBar**: ima rezervacije stolova u kasi i besplatnu aplikaciju za goste koja pokazuje slobodna mesta.

## 2. Proizvodi čije su stranice pročitane

Kolona „Otvoreni računi": „da" samo ako izvor govori o otvorenim stolovima ili porudžbinama; „delimično" ako opisuje samo srodne funkcije (podela računa, prebacivanje stola).

| # | Proizvod i proizvođač | Mapa stolova | Otvoreni računi | Platforma | Baza | API / integracije | Rezervacije | Cena (bez PDV gde je navedeno) | Izvor |
|---|---|---|---|---|---|---|---|---|---|
| 1 | **SKY POS** (u registru: NAV SOFT, Novi Sad) | da | da, menadžer vidi otvorene stolove | Windows, macOS; radi bez interneta uz sinhronizaciju u cloud; aplikacije za konobare i vlasnike | nepoznato | **REST „Sky API"** za računovodstvo, ERP, web šop i lojalnost | nepoznato | nepoznato | [članak](https://www.ugostiteljstvo.com/tehnologija/softver-za-ugostiteljstvo-sky-pos), [kasa](https://sky-pos.com/sky-pos-application), [početna](https://sky-pos.com/) |
| 2 | **eBar** (eBar Software d.o.o., Beograd) | nepoznato | nepoznato | kasa, aplikacija za konobare, web back office; OS nije naveden | nepoznato | **modul „eBar API"**, Wolt, Glovo, SEF | nije na spisku modula | 29 € (Go), 44 € (Standard) mesečno; konobarska aplikacija od 15 €; uvođenje 99 € | [ebar.rs](https://www.ebar.rs/) |
| 3 | **Harmony POS** | da | delimično (spajanje i prebacivanje) | Windows, macOS, Ubuntu; Android i iOS za konobare; radi bez interneta | nepoznato | Wolt, Glovo; postoji odeljak integracije/API, sadržaj nepročitan | nepoznato | 40 € kafić, 50 € restoran mesečno; uvođenje 100 € | [harmonypos.io](https://harmonypos.io/sr/products/restaurant) |
| 4 | **Cheers Bar** (VIRTEV d.o.o., Niš) | da, sa zauzetošću i trajanjem | da, stanje i iznos po stolu | Android aplikacija za konobare; za kasu nepoznato | nepoznato | Wolt, Glovo, WooCommerce; javni API nepoznat | nepoznato | nepoznato | [cheers.rs](https://cheers.rs/delatnosti/restorani) |
| 5 | **MS POS Restoran** (ATR Milenijum, Mladenovac) | da, prati raspored lokala | da, porudžbine po stolu | desktop, ekran na dodir; OS nije naveden | **PostgreSQL 8.3** | javni API nepoznat; veza sa njihovim MPS i POS Office | nepoznato | mesečni najam ili licenca; iznosi u posebnom cenovniku | [ms.rs](https://ms.rs/aplikacije/pos-restoran/) |
| 6 | **Garson POS** (2D Soft, Novi Sad) | da | delimično (podaci o porudžbini na stolu) | više računara, ekrani na dodir, mobilni uređaji; OS nije naveden | nepoznato | Glovo, Wolt, kuhinjski ekran; javni API nepoznat | nepoznato | poseban cenovnik | [garson.one](https://www.garson.one/sr/proizvodi/pos) |
| 7 | **DCS Cafe Soft** (DC SOFT) | da, zajednička za kasu i mobilne | delimično (podela i spajanje) | Windows; Android i iPhone za konobare | nepoznato | veza sa hotelskim i poslovnim softverom bez doplate, SEF; javni API nepoznat | nepoznato | 45 € mesečno; uvođenje 150 € | [dcsoft.rs](http://dcsoft.rs/programi/ugostiteljstvo) |
| 8 | **CloudBar / CaffeTouch** (IkreSoft, Novi Pazar) | nepoznato; stolovi i grupe se uređuju u aplikaciji | delimično (prebacivanje i zbirna naplata) | Windows, Linux, OS X, Android; iOS i web za menadžera | nepoznato | samo štampači | **da**, uz aplikaciju za goste | 30 € ili 60 € mesečno | [CloudBar](https://ikresoft.github.io/cloudbar.rs/) |
| 9 | **Kelner** (kelner.rs) | da | nepoznato | Windows 10/11, Android (iMin, Sunmi); podaci na serverima proizvođača | nepoznato | nepoznato | nepoznato | 2.400 ili 3.600 RSD mesečno | [kelner.rs](https://kelner.rs/) |
| 10 | **Gart** (Gart Solutions) | da, više prostorija | delimično (podela i prebacivanje) | u pregledaču, bez instalacije | nepoznato | nepoznato | nepoznato | 30 € mesečno | [gart.rs](https://gart.rs/caffe.html) |
| 11 | **petpos** (Petcom) | nepoznato; stolovi se pominju | nepoznato | web kasa, Sunmi ručni uređaj, aplikacija za vlasnika | nepoznato | Glovo, Wolt, e-faktura; javni API nepoznat | nepoznato | od 10 € (web kasa), 25 € (Start), 45 € (Business); Gastro po dogovoru | [petpos.rs](http://www.petpos.rs/) |
| 12 | **TiramisuERP Gastro** (Data Design; stranica je za Crnu Goru) | da, slobodni i zauzeti stolovi | da, više porudžbina na stolu | Windows, Android, cloud; radi bez interneta | nepoznato | kartični terminal; javni API nepoznat | **da**, kalendar; dodatak 30 € mesečno | 55, 76 ili 110 € mesečno po kasi | [tiramisuerp.com](https://tiramisuerp.com/me/gastro) |
| 13 | **Remaris X** (Monri Payments; kontakt za Hrvatsku) | da | da, otvorene narudžbe na tlocrtu | Android (Sunmi D3), cloud | nepoznato | kartični terminal, e-račun; javni API nepoznat | nepoznato | 69 € mesečno; prva godina 800 €; ugovor na 2 godine | [remarisx.com](https://remarisx.com/) |
| 14 | **POS Sector** | nepoznato | nepoznato | Windows, L-PFR ugrađen | nepoznato | nepoznato | nepoznato | nepoznato (stranica pominje 3 meseca besplatno) | [possector.rs](https://possector.rs/fiskalna-kasa/postupak-fiskalizacije-novi-zakon-o-fiskalizaciji/) (stranica iz 2021/22) |
| 15 | **Softver za ugostiteljstvo** (prodaje mts; stvarni proizvođač nepoznat) | nepoznato | nepoznato | nepoznato | nepoznato | nepoznato | samo hotelske, preko HotelSync | nepoznato; 14 dana probno | [mts.rs](https://mts.rs/Poslovni/Digitalni-ekosistem/Digitalno-poslovanje/softver-za-ugostiteljstvo) |

### Broj korisnika prema tvrdnjama proizvođača

- SKY POS: 4.000+ klijenata, pet zemalja; traži partnere u Srbiji, Sloveniji, BiH, Hrvatskoj i Velikoj Britaniji ([izvor](https://sky-pos.com/)).
- POS Sector: 4.000+ korisnika, iskustvo u Sloveniji, Hrvatskoj i Crnoj Gori ([izvor](https://possector.rs/fiskalna-kasa/postupak-fiskalizacije-novi-zakon-o-fiskalizaciji/)). Podatak je star.
- eBar: 2.000+ lokala, 30+ lanaca ([izvor](https://www.ebar.rs/)).
- Harmony: 50+ lokala u Srbiji ([izvor](https://harmonypos.io/sr/products/restaurant)).

### ESIR status

- SKY POS je u registru: 000-092-00-00457/2021-0000 od 14.12.2021, a verzija „SKY POS esir osnovni" 000-092-00-00404/2021-0000 od 18.11.2021 ([registar](https://purs.gov.rs/eFiskalizacija/registar-odobrenih-elemenata-efu.html)). Da je to isti proizvod kao na sky-pos.com je [PP], jer sajt ne navodi pravno lice.
- petpos navodi sertifikat 000-092-00-00104/2025-0000 ([petpos.rs](http://www.petpos.rs/)). Nismo ga proverili u registru.
- Harmony, Cheers i DCS na svojim stranicama navode ESIR ili usklađenost. Nismo ih proverili u registru.
- Za ostale proveriti u registru pre ugovora. Pročitana je samo prva od oko 21 strane.

## 3. Proizvodi nađeni, ali nepotvrđeni

Za ove postoji samo naslov u pretrazi ili zapis u registru. Funkcije su nepoznate.

| Proizvod | Šta znamo | Link |
|---|---|---|
| Halkom ESIR ugostiteljstvo | naslov kaže za kafiće i restorane; sajt nije mogao da se pročita | [halkom.rs](https://halkom.rs/halkom-esir-ugostiteljstvo/) |
| KELNER (Fiskom) | program za ugostiteljstvo; sajt nije mogao da se pročita; nepoznato da li je vezan za kelner.rs | [fiskom.rs](https://fiskom.rs/kelner-program-za-ugostiteljstvo/) |
| BKC SOFT | naslov: maloprodaja, restorani, kafići, hoteli | [bkcsoft.rs](http://www.bkcsoft.rs/index.php) |
| Softek, program za restoran | naslov | [softek.rs](https://www.softek.rs/knjigovodstveni-programi/program-za-knjizenje-restorana/) |
| Biro Servis, softver za ugostitelje | naslov | [biroservis.rs](https://biroservis.rs/softver-za-ugostitelje/) |
| MinSoftware | pojavljuje se u pretrazi za kase u restoranima | [minsoft.rs](https://minsoft.rs/) |
| Teron ESIR | ESIR softver; ugostiteljska namena nepoznata | [teron.rs](https://www.teron.rs/teron-esir/) |
| HOPS POSv3 (Hard Office, Zrenjanin) | u registru, 000-092-00-00396/2021-0000; namena nepoznata | [registar](https://purs.gov.rs/eFiskalizacija/registar-odobrenih-elemenata-efu.html) |
| BELATRIX POS2 (Belatrix, Beograd) | u registru, 00-092-00-00427/2021-0000; namena nepoznata | [registar](https://purs.gov.rs/eFiskalizacija/registar-odobrenih-elemenata-efu.html) |

**Region:** pokriveni su SKY POS, Remaris X, POS Sector i TiramisuERP. Za Severnu Makedoniju nije nađen nijedan lokalni proizvod, a za Datalab PANTHEON pretraga nije dala upotrebljiv podatak o ugostiteljskom modulu. Region traži posebno istraživanje.

## 4. Kako se svaki proizvod može povezati

Cela ova sekcija je [PP], osim gde stoji link. Nijedan put nije isproban.

**Put A: zvanični API ili dogovor sa proizvođačem (najbolji).** Kasa javlja „sto otvoren / zatvoren", a mi šaljemo rezervaciju i kod. Ovo je jedini put na kom kasa zaista može da blokira sto, jer proizvođač mora da ugradi prikaz rezervacije i polje za kod.

**Put B: lokalni agent koji samo čita bazu.** Mali program na računaru kase čita otvorene porudžbine i javlja stanje na server. Moguće samo uz poznatu bazu, pristup i saglasnost proizvođača. **Upis u tuđu bazu ne raditi** bez pisane saglasnosti: može da pokvari podatke i podršku.

**Put C: presretanje štampe porudžbina.** Virtuelni štampač čita nalog za šank i iz njega uzima broj stola. Daje „sto otvoren", ali zatvaranje i blokadu ne rešava pouzdano.

**Put D: ručno.** Konobar na tabletu sa Table Flow dodirom označava sto i kuca kod. Radi uz svaku kasu i treba da postoji kao rezerva.

| Proizvod | Predlog |
|---|---|
| SKY POS, eBar | A, odmah tražiti dokumentaciju |
| Harmony, Cheers, Garson, DCS | A preko dogovora; u međuvremenu D |
| MS POS Restoran | B za čitanje stanja, zatim A |
| Gart, Kelner, petpos | samo A ili D: Kelner drži podatke na svojim serverima, a Gart i petpos rade u pregledaču, pa lokalne baze verovatno nema |
| Remaris X | A; kasa je na Androidu i podaci su u cloudu, pa B verovatno otpada |
| TiramisuERP, CloudBar | nizak prioritet, imaju svoje rezervacije |
| POS Sector i proizvodi iz sekcije 3 | prvo utvrditi funkcije |

Presedan za ovakvu vezu: dotyourspot navodi integraciju svog menija i porudžbina sa Remarisom ([izvor](https://www.dotyourspot.com/en/integrations/remaris)). Rezervacije i stanje stolova tu se ne pominju.

## 5. eFiskalizacija

### Uloge

- **ESIR**: odobreni element u koji prodavac unosi podatke o prometu i iz kog se izdaje račun. **Procesor fiskalnih računa (PFR)**: od tih podataka pravi račun, potpisuje ga, čuva promet i šalje ga Poreskoj upravi. Zakon koristi pune nazive, ne skraćenice ([Zakon, čl. 2](https://www.paragraf.rs/propisi/zakon-o-fiskalizaciji-republike-srbije.html)).
- **L-PFR ili V-PFR**: obveznik bira sopstveni procesor, koji radi i bez interneta, ili procesor u sistemu Poreske uprave, koji traži stalnu vezu ([Zakon, čl. 6](https://www.paragraf.rs/propisi/zakon-o-fiskalizaciji-republike-srbije.html)). Prvi je u praksi L-PFR, drugi V-PFR ([objašnjenje](https://possector.rs/fiskalna-kasa/postupak-fiskalizacije-novi-zakon-o-fiskalizaciji/)).
- Bez interneta podaci se šalju po povratku veze, najkasnije pet dana od izdavanja ([Zakon](https://www.paragraf.rs/propisi/zakon-o-fiskalizaciji-republike-srbije.html)).

### Registar i odobrenje

- Poreska uprava vodi javni registar odobrenih ESIR i LPFR elemenata, sa pretragom po nazivu i proizvođaču ([registar](https://purs.gov.rs/eFiskalizacija/registar-odobrenih-elemenata-efu.html)).
- Zahtev podnosi dobavljač pre isporuke, posebno za svaki element. Isto važi za obveznika koji pravi softver **za sopstvene potrebe**. Rok za odluku je 15 dana ([Uredba, čl. 8](https://www.paragraf.rs/propisi/uredba-o-obliku-i-sadrzaju-registra-elemenata-vrstama-elektronskih-fiskalnih-uredjaja.html)).
- Izmena odobrenog elementa traži **nov zahtev** ([Uredba, čl. 9](https://www.paragraf.rs/propisi/uredba-o-obliku-i-sadrzaju-registra-elemenata-vrstama-elektronskih-fiskalnih-uredjaja.html)).
- Poreska uprava mora da održava testno okruženje i Tehničko uputstvo ([Uredba, čl. 12](https://www.paragraf.rs/propisi/uredba-o-obliku-i-sadrzaju-registra-elemenata-vrstama-elektronskih-fiskalnih-uredjaja.html)).

### Šta to znači za nas

**Da li konektor za rezervacije traži odobrenje?** Verovatno ne [PP]. Zakon kao odobrene delove navodi procesor i sistem za izdavanje računa, a konektor ne unosi promet i ne izdaje račun. Izričito izuzeće u izvorima **nije nađeno**. Dva rizika:
- Ako proizvođač kase zbog nas menja svoj ESIR, možda mora ponovo da podnese zahtev (čl. 9). To može da uspori svaku integraciju.
- Ako konektor menja podatke u kasi, granica je manje jasna. Zato prvo samo čitanje.

**Da li demo kasa traži odobrenje?** Da, pre izdavanja pravih računa: obveznik sme da koristi samo odobrene elemente, a dobavljač da isporuči samo takve ([Zakon, čl. 6 i 18](https://www.paragraf.rs/propisi/zakon-o-fiskalizaciji-republike-srbije.html)). Za prikaz bez pravog prometa i bez računa odobrenje po našem čitanju nije potrebno [PP]. Demo treba jasno označiti i ne štampati ništa što liči na fiskalni račun.

**Kazne** ([Zakon, čl. 15 i 18](https://www.paragraf.rs/propisi/zakon-o-fiskalizaciji-republike-srbije.html)):
- neevidentiran promet ili račun mimo odobrenog uređaja: pravno lice 300.000 do 2.000.000 RSD, preduzetnik 50.000 do 500.000 RSD;
- isporuka uređaja sa neodobrenim delovima: pravno lice 300.000 RSD, preduzetnik 150.000 RSD. Ovo bi pogodilo nas kao dobavljača.

### Otvoren sto, predračun i nalog za šank

- Fiskalni račun se izdaje u trenutku svakog prometa na malo, a obaveza važi i za avans ([Zakon](https://www.paragraf.rs/propisi/zakon-o-fiskalizaciji-republike-srbije.html)).
- **Predračun** se izdaje pre prometa ili avansa, kao obaveštenje kupcu. Nije fiskalni račun i mora da nosi oznaku „OVO NIJE FISKALNI RAČUN" ([Pravilnik, čl. 2](https://www.paragraf.rs/propisi/pravilnik-o-vrstama-fiskalnih-racuna-tipovima-transakcija-nacinima-placanja-pozivanju-na-broj.html)).
- Predračun nije obavezan ([ePreduzetnik](https://epreduzetnik.rs/vrste-fiskalnih-racuna/), [RaLink](https://ralink.rs/fiskalizacija/pitanja-i-odgovori-u-vezi-e-fiskalizacije/)). Ako se račun pravi na osnovu njega, mora da navede njegov broj ([Pravilnik, čl. 11](https://www.paragraf.rs/propisi/pravilnik-o-vrstama-fiskalnih-racuna-tipovima-transakcija-nacinima-placanja-pozivanju-na-broj.html)).
- **Otvoren sto i nalog za šank** pročitani propisi ne pominju. Kako kafići to rade u praksi nije potvrđeno izvorom. Naš zaključak [PP]: otvorena porudžbina je interni zapis u kasi, a račun se izdaje pri naplati. Da li se trenutkom prometa smatra usluživanje ili naplata, treba da odgovori Poreska uprava.
- **Depozit za rezervaciju:** ako Table Flow kasnije uvede kaparu, lokal verovatno mora da izda avansni račun [PP]. Bez depozita se ovo pitanje ne otvara.

### Pitanja za Poresku upravu ili advokata

1. Da li softver koji samo čita stanje stola i šalje rezervaciju u kasu traži odobrenje?
2. Da li proizvođač kase mora ponovo da odobri ESIR ako doda prikaz rezervacija i polje za kod?
3. Da li naša kasa može bez svog odobrenja da šalje porudžbinu u tuđ odobreni ESIR, koji zatim izdaje račun?
4. Kad nastaje promet kod posluživanja za stolom: pri usluživanju ili pri naplati?
5. Da li nalog za šank iz neodobrenog softvera sme da se štampa i koju oznaku mora da ima?
6. Zaštita podataka o ličnosti: ko je rukovalac kad ime i telefon gosta odu iz Table Flow u kasu? (Nije istraživano.)

## 6. Pet najboljih prvih meta

Redosled je naša procena na osnovu sekcije 2. Kriterijumi: znak da API postoji, mapa stolova, veličina, nepostojanje sopstvenih rezervacija.

1. **SKY POS.** Jedini sa opisanim REST API-jem, potvrđena mapa stolova, prisutan u regionu, u registru. Rizik: API je opisan za računovodstvo i web šop, ne za stolove, a na pročitanim stranicama samog proizvođača se ne pominje.
2. **eBar.** Proizvođač sam navodi API modul, 2.000+ lokala, modul za rezervacije nije na spisku. Rizik: stranica o API-ju je dvaput vratila grešku, a mapa stolova nije potvrđena.
3. **Harmony POS.** Noviji proizvod za više platformi, mapa stolova, odeljak za integracije/API. Rizik: mala baza korisnika (50+).
4. **Cheers Bar.** Već prikazuje zauzetost stolova uživo, što je tačno podatak koji nam treba. Domaći proizvođač iz Niša. Rizik: API i broj korisnika nepoznati.
5. **MS POS Restoran.** Jedini sa poznatom bazom, i to PostgreSQL, koji koristi i Table Flow. Dobar za probu lokalnog agenta. Rizik: navedena verzija 8.3 je veoma stara, a broj korisnika nepoznat.

Prva rezerva: **DCS Cafe Soft**, jer već nudi vezu sa hotelskim i poslovnim softverom. Druga: **Garson**.

Kad stigne odgovor o API-ju, redosled prva dva može da se zameni. Zato pisati SKY POS i eBar istovremeno.

### Pitanja za svakog proizvođača

1. Da li API daje spisak stolova i stanje (slobodan, otvoren, zatvoren)?
2. Da li šalje događaj u trenutku promene ili mora da se proverava na interval?
3. Može li spolja da se upiše rezervacija i da se sto prikaže kao blokiran?
4. Može li konobar da unese kod gosta i da se rezultat vrati nama?
5. Da li izmena traži ponovno odobrenje ESIR-a, koliko košta i ko je održava?
6. Postoji li testno okruženje?

## 7. Šta nije urađeno

- Pretraga nije iscrpna; region van Srbije je samo dotaknut.
- Nisu pročitani: eBar API (greška servera), Halkom i Fiskom (nedostupna pravila za robote), Tehničko uputstvo na tap.suf.purs.gov.rs (greška). Uloge i vrste računa su zato zasnovane na zakonu, uredbi i pravilniku, ne na Tehničkom uputstvu.
- Zakon je pročitan iz kopije od 25.10.2026. Proveriti da li je u međuvremenu menjan.
- Nijedan proizvod nije instaliran ni isproban i nijedan proizvođač nije kontaktiran.
