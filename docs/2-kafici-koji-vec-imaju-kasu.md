# Kako povezati kafiće koji već imaju kasu

Kafić zadržava svoj program i u njemu se ništa ne menja. Na računar kase ide mali program, **[most](../most/README.md)**. On sazna koji su stolovi otvoreni i javlja ih Table Flow-u, a konobaru pokazuje koji sto uskoro ima rezervaciju.

**Most još nije proban na pravoj kasi u kafiću.** To je sledeći korak.

**Jedino što ne može bez proizvođača kase:** da sto bude zaključan u tuđem programu. Most upozori konobara, ali ne može da ga spreči da otvori rezervisan sto.

## 1. Četiri načina da most vidi stolove

Izaberi prvi koji je moguć u tom lokalu.

| | Način | Šta traži | Napomena |
| --- | --- | --- | --- |
| 1 | **Proizvođač kase** šalje podatke sam | Njegovu saradnju | Opis je u [ugovoru za kase](UGOVOR-ZA-KASE.md) |
| 2 | **Čitanje baze** ili fajla kase, bez upisa | Nalog koji sme samo da čita | Kasni nekoliko sekundi. Šta je provereno piše u [uputstvu za most](../most/README.md) |
| 3 | **Porudžbina za šank**: most stoji između kase i štampača | Mrežni štampač i broj stola na papiru | **Ako most stane, staje i štampa u šanku.** Samo ako 1 i 2 ne mogu |
| 4 | **Prozor pored kase**: konobar dodirne sto kad gosti sednu i kad odu | Ništa | Zavisi od toga da konobar ne zaboravi |

Prozor pored kase je koristan i kada most čita stolove sam, jer se u njemu vide rezervacije.

### Pitanje koje odlučuje sve

> Da li konobari otvaraju sto u kasi čim gost naruči, ili tek kad naplaćuju?

Ako kucaju tek na kraju, nijedan način osim prozora neće zacrveniti sto na vreme. Pitaj ovo pre svega ostalog.

## 2. Uvođenje u jednom kafiću

**Pre dolaska, telefonom:**

1. Kako se zove program i ko ga održava?
2. Koji je Windows? Potreban je Windows 10 ili noviji.
3. Štampa li se porudžbina u šanku i piše li na njoj broj stola? Traži sliku.
4. Ko ima pristup bazi: vlasnik, serviser ili niko?
5. Da li se sto otvara odmah ili na kraju?

**U lokalu:**

1. Nacrtaj stolove u Table Flow-u.
2. U **Podešavanjima** izaberi „Kasa koju već imamo”, sačuvaj i napravi ključ.
3. Pokreni most i upiši adresu servera i ključ. Od tog trenutka radi prozor pored kase.
4. Ako čitaš bazu: serviser pravi nalog koji sme samo da čita, a `npm run pregled` pokaže tabele koje liče na račune.
5. Otvori probni sto u kasi, napiši upit i proveri ga sa `npm run pregled -- --upit`.
6. Poveži oznake, na primer „Bašta 3” je sto 12. Most prijavi one koje ne poznaje.
7. Provedi jednu smenu sa konobarima.

Kod gosta sa rezervacijom osoblje upisuje u konobar panelu, na telefonu ili u pregledaču na istom računaru.

Upit napisan jednom trebalo bi da važi za sve lokale sa istim programom i verzijom. Zato prvo biraj program koji ima najviše kafića u tvom gradu.

**Papir pre početka:** kratka pisana saglasnost vlasnika. U njoj piše šta most čita, šta šalje i kako se uklanja. Pročitaj i ugovor kafića sa proizvođačem kase, jer može da ograniči dodatne programe.

## 3. Kome se javiti prvo

Prema [istraživanju od 26. 12. 2026](istrazivanje/01-kase-srbija.md), sa sajtova proizvođača:

| Program | Zašto | Prvo pitanje |
| --- | --- | --- |
| [SKY POS](https://sky-pos.com/) | Ima REST API i traži partnere | Da li API daje otvorene stolove? |
| [eBar](https://www.ebar.rs/), Beograd | Ima modul „eBar API” | Da li API daje otvorene stolove? |
| [Harmony POS](https://harmonypos.io/sr/products/restaurant) | Mapa stolova, veze sa servisima za dostavu | Šta je dostupno u integracijama? |
| [Cheers Bar](https://cheers.rs/delatnosti/restorani), Niš | Mapa sa zauzetošću | Mogu li da šalju spisak otvorenih stolova? |
| [MS POS Restoran](https://ms.rs/aplikacije/pos-restoran/) | Javno navodi bazu PostgreSQL 8.3 | Mogu li da daju nalog za čitanje? Verzija je vrlo stara, pa most prvo treba probati na njoj |

## 4. Hosting pre prvog lokala

Most se javlja svakog minuta, pa server i baza ne spavaju dok je kasa upaljena. Besplatni planovi to možda ne podnose ceo mesec: prema istraživanju, besplatan Neon ima ograničen broj sati rada baze i može da stane pre kraja meseca. Proveri današnje uslove pre prvog pravog lokala; vidi [DEPLOY.md](../DEPLOY.md#lokali-sa-svojom-kasom).

## 5. Fiskalizacija

Ovo je naše čitanje propisa, a ne pravni savet.

- Most ne vidi promet i ne izdaje račune, pa verovatno ne traži odobrenje. Traži pisanu potvrdu Poreske uprave pre prodaje.
- Most ne upisuje u bazu kase i nikad ne sme da stoji između kase i fiskalnog uređaja.
- **Nikad ne otvaraj lažan sto „Rezervisano” u tuđoj kasi.** Takav račun može greškom da se naplati i postane fiskalni račun.

## 6. Šta može da pođe naopako

| Rizik | Šta uraditi |
| --- | --- |
| Konobari ne otvaraju sto odmah | Prozor pored kase i dogovor sa vlasnikom. Bez toga nijedna tehnika ne pomaže |
| Nadogradnja kase promeni bazu | Most prijavi da ne može da čita i ne oslobađa stolove. Upit se tada menja |
| Proizvođač se protivi | Pročitaj ugovor. Rezerva je prozor pored kase |
| Most ili internet ne radi | Kasa radi i bez nas. Vlasnik u podešavanjima vidi kada se kasa poslednji put javila |
