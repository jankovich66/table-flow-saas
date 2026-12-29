# Objavljivanje Table Flow aplikacije

| Deo | Servis | Alternativa |
| --- | --- | --- |
| PostgreSQL baza | Neon | Supabase |
| Backend (NestJS, Docker) | Render | Railway |
| Frontend (Angular) | Vercel | – |

Idi ovim redom, jer svaki korak koristi adresu iz prethodnog: **baza → backend → frontend → CORS**.

Sva tri servisa povezuješ sa GitHub repozitorijumom, granom `main`. Nazivi dugmadi na sajtovima servisa mogu vremenom da se promene.

## Pre početka

Napravi tajni ključ za prijave i sačuvaj ga u menadžeru lozinki:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

Tajne (`JWT_SECRET`, adrese baze, `SEED_DEFAULT_PASSWORD`) upisuj samo u podešavanja servisa. Nikad ih ne stavljaj u kod niti u `.env.example`.

## 1. Baza

### Neon

1. Napravi projekat sa **PostgreSQL 16**, u regionu blizu korisnika (npr. Frankfurt). Isti region izaberi i za backend.
2. Otvori **Connect** i kopiraj dve adrese:
   - sa uključenim **Connection pooling** (domen sadrži `-pooler`) → `DATABASE_URL`
   - sa isključenim → `DIRECT_URL`, samo za migracije
3. Obe treba da se završavaju sa `sslmode=require`.

### Supabase (alternativa)

1. Napravi projekat i otvori **Connect**.
2. Kopiraj **Session pooler** adresu (port `5432`) → `DATABASE_URL`. `DIRECT_URL` tada nije potreban.
3. Ne koristi *Transaction pooler* (port `6543`), jer migracije preko njega nisu pouzdane. Direktna adresa bez doplate radi samo preko IPv6.

Tabele ne praviš ručno: backend pri svakom pokretanju primenjuje nove migracije.

## 2. Backend

### Render

1. **New → Web Service**, pa izaberi repozitorijum.
2. Podešavanja:

   | Polje | Vrednost |
   | --- | --- |
   | Branch | `main` |
   | Root Directory | `backend` |
   | Language / Runtime | `Docker` |
   | Dockerfile Path | `./Dockerfile` |
   | Docker Command | prazno |
   | Health Check Path | `/health` |
   | Instances | `1` |

3. Dodaj promenljive:

   | Promenljiva | Obavezna | Vrednost |
   | --- | --- | --- |
   | `DATABASE_URL` | da | adresa iz koraka 1 |
   | `DIRECT_URL` | za Neon | adresa bez `-pooler` |
   | `JWT_SECRET` | da | ključ iz pripreme, najmanje 32 znaka. Ako ga kasnije promeniš, svi se prijavljuju ponovo, a PIN-ovi za kasu se postavljaju iz početka |
   | `CORS_ORIGIN` | da | za sada `http://localhost:4200`; menja se u koraku 4 |
   | `TRUST_PROXY` | da | `1`, pa proveri u koraku 5 |
   | `SWAGGER_ENABLED` | ne | `true` samo ako želiš javan `/api/docs` |

   `PORT` postavlja Render, a `NODE_ENV=production` Dockerfile. Ne dodaj ih.
4. Pokreni deploy i otvori `https://<ime-servisa>.onrender.com/health`. Treba da piše:

   ```json
   { "status": "ok", "database": "up" }
   ```

### Railway (alternativa)

1. **New Project → Deploy from GitHub repo**.
2. U **Settings** postavi *Root Directory* na `/backend`. Railway sam pronalazi `Dockerfile`.
3. Dodaj iste promenljive i *Healthcheck Path* `/health`. Ostavi jednu repliku.
4. U **Networking** izaberi **Generate Domain**.

## 3. Frontend (Vercel)

1. **Add New → Project**, pa izaberi repozitorijum.
2. **Root Directory** postavi na `frontend`. Ostalo Vercel čita iz `frontend/vercel.json`.
3. Dodaj promenljivu:

   | Promenljiva | Vrednost |
   | --- | --- |
   | `API_URL` | adresa backenda, npr. `https://table-flow-api.onrender.com`, bez putanje |

4. Pokreni deploy. Ako `API_URL` nedostaje ili nije ispravan, build staje i u logu piše zašto.

`API_URL` se upisuje u aplikaciju **tokom build-a**. Posle svake promene pokreni **Redeploy**.

## 4. Poveži frontend i backend

Na backend servisu postavi `CORS_ORIGIN` na adresu sa Vercel-a. Više domena razdvoji zarezom:

```text
https://table-flow.vercel.app,https://www.tvoj-domen.rs
```

Navedi pun domen sa `https://`. Znak `*` nije podržan, pa svaki Vercel *preview* domen dodaješ posebno. Isto podešavanje važi i za HTTP i za WebSocket.

## 5. Provera

1. `/health` vraća `200`.
2. Otvori frontend, pa neku stranicu lokala, i osveži je. Ne sme da vrati 404.
3. Registruj lokal na `/register` i dodaj stolove.
4. Otvori lokal u dva prozora. Zauzmi sto u jednom: u drugom treba odmah da se promeni, a oznaka je „Uživo”.
5. Proveri `TRUST_PROXY`, od koga zavisi ograničenje broja prijava. Pokreni ovo **tri puta**, i svaki put promeni poslednji broj adrese `203.0.113.1`:

   ```powershell
   curl.exe -s -i -X POST "https://<backend>/auth/login" -H "X-Forwarded-For: 203.0.113.1" -d "email=proba@example.com" -d "password=pogresna" | Select-String "X-RateLimit-Remaining"
   ```

   - Broj se smanjuje (9, 8, 7): lažna adresa ne prolazi, dobro je.
   - Broj ostaje 9: `TRUST_PROXY` je **prevelik**. Smanji ga za 1.

   Zatim u roku od jednog minuta pokreni istu komandu sa druge mreže, npr. preko mobilnog interneta. Treba da kreće ponovo od 9. Ako nastavlja da opada, `TRUST_PROXY` je premali: povećaj ga za 1 i ponovi obe provere.

   Broj proxy servera zavisi od servisa i može da se promeni, zato ga izmeri. Kada nisi siguran, ostavi manji broj: tada više korisnika deli limit, ali niko ne može da ga zaobiđe.

## 6. Demo podaci (nije obavezno)

Seed pravi primere lokala i **test naloge sa javno poznatim email adresama**. Koristi ga samo za demo ili staging bazu, ne za bazu sa pravim korisnicima: na postojećim test lokalima vraća početne podatke i lozinke.

Pokreće se sa tvog računara, iz foldera `backend`:

```powershell
npm ci
```

```powershell
npx prisma generate
```

Zatim u istom prozoru:

```powershell
$env:DATABASE_URL = '<adresa demo baze>'
```

```powershell
$env:SEED_DEFAULT_PASSWORD = '<nova lozinka, najmanje 12 znakova>'
```

```powershell
npx prisma db seed
```

Na kraju **zatvori taj prozor**, da sledeće komande ne bi radile nad demo bazom.

- Ta lozinka važi za sve test naloge. Bez nje seed odbija da radi nad bazom koja nije na `localhost`.
- Za samo jedan lokal dodaj `$env:SEED_ONLY = 'kafeterija-trg'`.
- `npm run seed:menu` dodaje samo cenovnik, i to test lokalima koji ga nemaju. Ostale podatke ne menja.
- Uz `NODE_ENV=production` seed ne radi.

## Nove verzije

Push na `main` pokreće nov deploy na oba servisa. Migracije se primenjuju pre pokretanja servera. Ako migracija ne uspe, nova verzija se ne pokreće, a razlog je u logu backenda.

Povratak na staru verziju aplikacije **ne vraća** bazu. Pre deploy-a sa novom migracijom napravi kopiju baze (na Neon-u je dovoljan nov *branch*).

## Lokalna proba Docker slike

Iz korena projekta, uz pokrenutu lokalnu bazu. Migracije se primenjuju na bazu iz `DATABASE_URL`, u ovom primeru na razvojnu:

```powershell
docker build -t table-flow-api backend
```

```powershell
docker run --rm -p 3001:3000 -e DATABASE_URL="postgresql://postgres:postgrespassword@host.docker.internal:5436/table_flow" -e JWT_SECRET="samo-za-lokalnu-probu-najmanje-32-znaka" table-flow-api
```

Provera je na `http://localhost:3001/health`.

## Ograničenja

- **Samo jedna instanca backenda.** WebSocket događaji i ograničenje prijava su u memoriji procesa. Za više instanci potreban je zajednički Redis.
- **Besplatni planovi se uspavljuju.** Prvi zahtev posle pauze može da traje oko jednog minuta, a do tada se vidi „Server nije dostupan”.
- **Dok server spava, stolovi se ne oslobađaju sami.** Automatski No-Show radi samo dok je server budan, a zaostale rezervacije obrađuje čim se probudi.
- **QR nalepnice štampaj tek na konačnoj adresi sajta.** Adresa je deo QR koda, pa posle promene domena nalepnice moraju ponovo da se odštampaju.
- **Jedna vremenska zona.** Svi lokali rade po vremenu `Europe/Belgrade`.

## Lokali sa svojom kasom

Program [most](most/README.md) radi na računaru kase u lokalu, a ne na serveru. Render i Vercel ga ne objavljuju, jer grade samo foldere `backend` i `frontend`.

Dok je kasa upaljena, most se javlja svakog minuta, pa server i baza ne spavaju. **Pre prvog pravog lokala proveri mesečno ograničenje rada na besplatnim planovima**, naročito za bazu: kada se potroši, baza može da stane do sledećeg meseca.

## Česti problemi

| Problem | Uzrok i rešenje |
| --- | --- |
| U konzoli piše CORS greška | `CORS_ORIGIN` se ne poklapa sa adresom u pregledaču. Proveri `https://` i `www`. |
| `JWT_SECRET mora imati najmanje 32 znaka` | Promenljiva nedostaje ili je prekratka. |
| Migracija stoji ili prijavljuje *advisory lock* | Migracije idu preko pooler-a. Postavi `DIRECT_URL`. |
| `/health` vraća `503` | Baza ne odgovara. Proveri `DATABASE_URL` i da li je projekat na Neon-u ili Supabase-u pauziran. |
| Aplikacija zove `api.example.com` | Build nije išao kroz `npm run build:deploy`. Proveri *Root Directory* i *Build Command* na Vercel-u. |
| Most javlja da ključ nije ispravan | Vlasnik je napravio nov ključ ili poništio stari. Napravi nov u **Podešavanjima** i upiši ga u most. |
| Prijava javlja „Previše pokušaja” svim korisnicima | `TRUST_PROXY` nedostaje ili je premali. Vidi korak 5. |
