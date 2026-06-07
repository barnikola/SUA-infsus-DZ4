# SUA – Sustav za upravljanje autoškolom

Projektni zadatak za kolegij Informacijski sustavi 2, FER.

## Što aplikacija radi

Tri ekrana:
- **Termini nastave** — master-detail CRUD za zakazivanje sati vožnje i teorije
- **Kategorije dozvole** — šifrarnik kategorija (B, A, A1, C, BE)
- **Procesi osposobljavanja** — automatizacija poslovnog procesa pomoću Camunda BPM

## Tech stack

- React 19 + Vite (frontend, port 5173)
- Express 5 / Node.js (backend, port 3002)
- PostgreSQL (baza podataka)
- Camunda Platform 7 Run (BPM engine, port 8080) — pokreće se u Dockeru

## Preduvjeti

- Node.js 18+
- PostgreSQL (lokalno)
- Docker Desktop

---

## Pokretanje — korak po korak

### 1. Instaliraj ovisnosti

```bash
npm install
```

### 2. Pokreni Camunda engine

```bash
docker compose up -d
```

Pričekaj 30-60 sekundi. Provjeri da radi na `http://localhost:8080` (login: `admin` / `admin`).

### 3. Postavi bazu podataka

Kreiraj bazu ako ne postoji:

```bash
psql -U postgres -c "CREATE DATABASE sua_autoskola;"
```

Pokreni schema + seed podatke:

```bash
npm run db:reset
```

Ako imaš drugačije PostgreSQL credentialse, napravi `.env` u rootu:

```
DATABASE_URL=postgres://user:password@localhost:5432/sua_autoskola
```

### 4. Pokreni backend (Terminal 1)

```bash
npm run dev:server
```

Trebaš vidjeti:
```
SUA API listening on http://127.0.0.1:3002
BPMN deployed: <id> (osposobljavanje)
```

### 5. Pokreni frontend (Terminal 2)

```bash
npm run dev:client
```

Otvori `http://localhost:5173`

---

## Korištenje

### Termini nastave i Kategorije dozvole
Standardni CRUD — dodaj, uredi, obriši zapise kroz master-detail sučelje.

### Procesi osposobljavanja (DZ4 — automatizacija)

Klikni **Procesi** u lijevom izborniku.

**Pokretanje procesa:**
1. Odaberi kandidata iz dropdowna
2. Klikni **Pokreni proces**
3. Kandidati koji već imaju dovoljno sati automatski preskaču završene faze

**Faze procesa:**
- **Evidencija teorije** — klikaj "Evidentiraj +1h teorije" dok teorijski minimum nije ispunjen
- **Evidencija vožnje** — klikaj "Evidentiraj +1h vožnje" dok vozački minimum nije ispunjen
- **Prijava na ispit** — klikni "Prijavi na ispit"
- **Čeka rezultat** — odaberi Položio/Nije položio i klikni "Unesi rezultat"
  - Položio → proces završava, kandidat dobiva vozačku
  - Nije položio → proces se vraća na fazu vožnje

Procesni ekran evidentira odrađene sate kao +1h događaje u Camunda procesu i za svaki novi sat upisuje održani termin u bazu. Instruktor i vozilo preuzimaju se iz zadnjeg prethodnog termina kandidata.

**Vizualizacija u Camundi:**
Otvori `http://localhost:8080` → Cockpit → Processes → `osposobljavanje_kandidata` — vidiš BPMN dijagram s aktivnim tokenima.

---

## Korisne skripte

```bash
npm run db:reset            # Resetira cijelu bazu (schema + seed)
npm run db:reset-kandidati  # Resetira samo sate i statuse kandidata
```

---

## Struktura projekta

```
src/
  client/
    components/      # React stranice (Termini, Kategorije, Procesi)
    lib/             # API klijent, payload helpers
    styles/          # CSS
  server/
    controllers/     # HTTP handleri (termin, category, lookup, proces)
    services/        # Poslovna logika (termin, category, lookup, proces)
    repositories/    # Pristup podacima (termin, category, lookup)
    routes/          # Express rute
    processes/       # BPMN model (osposobljavanje.bpmn)
    db/              # Pool, schema, reset skripte
    config/          # ENV konfiguracija
    errors/          # AppError klasa
database/
  setup.sql          # Inicijalni schema + seed za PostgreSQL
docker-compose.yml   # Camunda BPM engine
>>>>>>> 1d314d9 (Dodaj korisnicko sucelje za Camunda procese)
```
