import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AppError } from '../errors/AppError.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BPMN_PATH = path.join(__dirname, '../processes/osposobljavanje.bpmn');
const PROCESS_KEY = 'osposobljavanje_kandidata';

export class ProcesService {
  constructor(camundaUrl, pool) {
    this.base = `${camundaUrl}/engine-rest`;
    this.pool = pool;
  }

  // ── Camunda HTTP helper ────────────────────────────────────────────────────

  async _req(endpoint, options = {}) {
    const { body } = options;
    const isForm = body instanceof FormData;
    const response = await fetch(`${this.base}${endpoint}`, {
      ...options,
      headers: {
        ...(!isForm && body ? { 'Content-Type': 'application/json' } : {}),
        ...options.headers
      },
      body: isForm ? body : (body ? JSON.stringify(body) : undefined)
    });

    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw new Error(`Camunda ${response.status}: ${text}`);
    }
    if (response.status === 204) return null;
    return response.json();
  }

  _sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  // ── BPMN deployment ────────────────────────────────────────────────────────

  async deployBpmn() {
    const xml = await fs.readFile(BPMN_PATH, 'utf8');
    const form = new FormData();
    form.append('deployment-name', 'osposobljavanje');
    form.append('enable-duplicate-filtering', 'true');
    form.append('deployment-source', 'SUA App');
    form.append(
      'osposobljavanje.bpmn',
      new Blob([xml], { type: 'application/octet-stream' }),
      'osposobljavanje.bpmn'
    );
    const result = await this._req('/deployment/create', { method: 'POST', body: form });
    console.log(`BPMN deployed: ${result.id} (${result.name})`);
    return result;
  }

  // ── DB helpers ─────────────────────────────────────────────────────────────

  async _kandidat(id) {
    const { rows } = await this.pool.query(
      `SELECT k.id,
              ku.ime || ' ' || ku.prezime AS ime,
              k.odslusani_sati_teorija AS sati_teorija,
              k.odslusani_sati_voznja  AS sati_voznja,
              kd.min_sati_teorija,
              kd.min_sati_voznja
       FROM kandidat k
       JOIN korisnik ku ON ku.id = k.korisnik_id
       JOIN kategorija_dozvole kd ON kd.id = k.kategorija_id
       WHERE k.id = $1`,
      [id]
    );
    return rows[0] ?? null;
  }

  async _updateSatiTeorija(kandidatId, sati) {
    await this.pool.query(
      'UPDATE kandidat SET odslusani_sati_teorija = $1 WHERE id = $2',
      [sati, kandidatId]
    );
  }

  async _updateSatiVoznja(kandidatId, sati) {
    await this.pool.query(
      'UPDATE kandidat SET odslusani_sati_voznja = $1 WHERE id = $2',
      [sati, kandidatId]
    );
  }

  async _updateStatus(kandidatId, status) {
    await this.pool.query(
      'UPDATE kandidat SET status = $1 WHERE id = $2',
      [status, kandidatId]
    );
  }

  _formatDbTimestamp(date) {
    const pad = (part) => String(part).padStart(2, '0');
    return [
      date.getFullYear(),
      pad(date.getMonth() + 1),
      pad(date.getDate())
    ].join('-') + ' ' + [
      pad(date.getHours()),
      pad(date.getMinutes())
    ].join(':');
  }

  async _predlozakTermina(kandidatId, vrsta) {
    const preferred = await this.pool.query(
      `SELECT instruktor_id, vozilo_id, kraj
       FROM termin
       WHERE kandidat_id = $1 AND vrsta = $2
       ORDER BY pocetak DESC, id DESC
       LIMIT 1`,
      [kandidatId, vrsta]
    );
    if (preferred.rows[0]) return preferred.rows[0];

    const fallback = await this.pool.query(
      `SELECT instruktor_id, vozilo_id, kraj
       FROM termin
       WHERE kandidat_id = $1
       ORDER BY pocetak DESC, id DESC
       LIMIT 1`,
      [kandidatId]
    );
    if (fallback.rows[0]) return fallback.rows[0];

    throw new AppError(
      'Kandidat nema prethodni termin iz kojeg se mogu preuzeti instruktor i vozilo.',
      409
    );
  }

  async _sljedeciTerminProzor(predlozak) {
    const latestResourceTermin = await this.pool.query(
      `SELECT MAX(kraj) AS kraj
       FROM termin
       WHERE status <> 'Otkazan'
         AND (instruktor_id = $1 OR vozilo_id = $2)`,
      [predlozak.instruktor_id, predlozak.vozilo_id]
    );

    let pocetak = new Date();
    for (const value of [predlozak.kraj, latestResourceTermin.rows[0]?.kraj]) {
      const date = value ? new Date(value) : null;
      if (date && !Number.isNaN(date.getTime()) && date > pocetak) {
        pocetak = date;
      }
    }

    const kraj = new Date(pocetak);
    kraj.setHours(kraj.getHours() + 1);

    return {
      pocetak: this._formatDbTimestamp(pocetak),
      kraj: this._formatDbTimestamp(kraj)
    };
  }

  async _evidentirajSat(kandidatId, vrsta, sati, predlozak) {
    const terminPredlozak = predlozak ?? await this._predlozakTermina(kandidatId, vrsta);
    const { pocetak, kraj } = await this._sljedeciTerminProzor(terminPredlozak);
    const updateSatiSql = vrsta === 'teorija'
      ? 'UPDATE kandidat SET odslusani_sati_teorija = $1 WHERE id = $2'
      : 'UPDATE kandidat SET odslusani_sati_voznja = $1 WHERE id = $2';
    const label = vrsta === 'teorija' ? 'teorije' : 'vožnje';

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(updateSatiSql, [sati, kandidatId]);
      await client.query(
        `INSERT INTO termin
           (kandidat_id, instruktor_id, vozilo_id, pocetak, kraj, vrsta, status, napomena)
         VALUES ($1, $2, $3, $4, $5, $6, 'Odrzan', $7)`,
        [
          kandidatId,
          terminPredlozak.instruktor_id,
          terminPredlozak.vozilo_id,
          pocetak,
          kraj,
          vrsta,
          `Evidentirano kroz Camunda proces: +1h ${label}.`
        ]
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  // ── Auto-advance: skip phases already completed in DB ─────────────────────
  // Called right after process start. If a candidate already has enough teorija
  // or voznja hours, we silently complete those tasks so the process lands on
  // the correct first pending task.

  async _autoAdvance(processInstanceId, satiTeorija, minSatiTeorija, satiVoznja, minSatiVoznja) {
    await this._sleep(400);
    const tasks = await this._req(`/task?processInstanceId=${processInstanceId}`);
    if (!tasks.length) return;

    const task = tasks[0];

    if (task.taskDefinitionKey === 'Task_teorija' && satiTeorija >= minSatiTeorija) {
      await this._req(`/task/${task.id}/complete`, {
        method: 'POST',
        body: { variables: { satiTeorija: { value: satiTeorija, type: 'Integer' } } }
      });
      await this._autoAdvance(processInstanceId, satiTeorija, minSatiTeorija, satiVoznja, minSatiVoznja);
    } else if (task.taskDefinitionKey === 'Task_voznja' && satiVoznja >= minSatiVoznja) {
      await this._req(`/task/${task.id}/complete`, {
        method: 'POST',
        body: { variables: { satiVoznja: { value: satiVoznja, type: 'Integer' } } }
      });
    }
  }

  // ── Process operations ─────────────────────────────────────────────────────

  async pokreniProces(kandidatId) {
    const k = await this._kandidat(kandidatId);
    if (!k) throw new AppError('Kandidat nije pronađen.', 404);

    const { rows: statusRows } = await this.pool.query(
      'SELECT status FROM kandidat WHERE id = $1', [kandidatId]
    );
    if (statusRows[0]?.status === 'Polozio') {
      throw new AppError('Kandidat je već položio ispit i dobio vozačku dozvolu.', 409);
    }

    const existing = await this._req(
      `/process-instance?businessKey=${kandidatId}&processDefinitionKey=${PROCESS_KEY}`
    );
    if (existing.length > 0) throw new AppError('Proces za ovog kandidata već je aktivan.', 409);

    const instance = await this._req(`/process-definition/key/${PROCESS_KEY}/start`, {
      method: 'POST',
      body: {
        businessKey: String(kandidatId),
        variables: {
          kandidatId:     { value: k.id,             type: 'Integer' },
          kandidatIme:    { value: k.ime,             type: 'String'  },
          satiTeorija:    { value: k.sati_teorija,    type: 'Integer' },
          satiVoznja:     { value: k.sati_voznja,     type: 'Integer' },
          minSatiTeorija: { value: k.min_sati_teorija, type: 'Integer' },
          minSatiVoznja:  { value: k.min_sati_voznja,  type: 'Integer' }
        }
      }
    });

    await this._updateStatus(kandidatId, 'Aktivna nastava');

    // Skip phases the candidate already satisfies
    await this._autoAdvance(
      instance.id,
      k.sati_teorija, k.min_sati_teorija,
      k.sati_voznja,  k.min_sati_voznja
    );

    return instance;
  }

  async dohvatiProcese() {
    const instances = await this._req(
      `/process-instance?processDefinitionKey=${PROCESS_KEY}&sortBy=instanceId&sortOrder=asc`
    );

    return Promise.all(instances.map(async (inst) => {
      const [tasks, vars] = await Promise.all([
        this._req(`/task?processInstanceId=${inst.id}`),
        this._req(`/process-instance/${inst.id}/variables`)
      ]);

      const task = tasks[0] ?? null;
      const v = (key) => vars[key]?.value ?? null;

      return {
        id:             inst.id,
        businessKey:    inst.businessKey,
        kandidatIme:    v('kandidatIme'),
        satiTeorija:    v('satiTeorija'),
        satiVoznja:     v('satiVoznja'),
        minSatiTeorija: v('minSatiTeorija'),
        minSatiVoznja:  v('minSatiVoznja'),
        taskId:         task?.id ?? null,
        faza:           task?.name ?? 'Čekanje na rezultat ispita',
        taskKey:        task?.taskDefinitionKey ?? null
      };
    }));
  }

  async _aktivniTask(processInstanceId) {
    const tasks = await this._req(`/task?processInstanceId=${processInstanceId}`);
    if (!tasks.length) throw new AppError('Nema aktivnog taska za ovaj proces.', 409);
    return tasks[0];
  }

  async zakaziTeoriju(processInstanceId) {
    const task = await this._aktivniTask(processInstanceId);
    if (task.taskDefinitionKey !== 'Task_teorija') {
      throw new AppError('Proces nije u fazi teorijske nastave.', 409);
    }

    const vars = await this._req(`/process-instance/${processInstanceId}/variables`);
    const current = vars.satiTeorija?.value ?? 0;
    const min     = vars.minSatiTeorija?.value ?? 0;
    const kandidatId = vars.kandidatId?.value;

    // Never overshoot: if already at/above minimum, just complete the task
    // (gateway will fire true → advance to voznja)
    const newSati = current >= min ? current : current + 1;
    const terminPredlozak = kandidatId && newSati > current
      ? await this._predlozakTermina(kandidatId, 'teorija')
      : null;

    await this._req(`/task/${task.id}/complete`, {
      method: 'POST',
      body: { variables: { satiTeorija: { value: newSati, type: 'Integer' } } }
    });

    if (kandidatId) {
      if (newSati > current) {
        await this._evidentirajSat(kandidatId, 'teorija', newSati, terminPredlozak);
      } else {
        await this._updateSatiTeorija(kandidatId, newSati);
      }
    }

    return { satiTeorija: newSati };
  }

  async zakaziVoznju(processInstanceId) {
    const task = await this._aktivniTask(processInstanceId);
    if (task.taskDefinitionKey !== 'Task_voznja') {
      throw new AppError('Proces nije u fazi vožnje.', 409);
    }

    const vars = await this._req(`/process-instance/${processInstanceId}/variables`);
    const current = vars.satiVoznja?.value ?? 0;
    const min     = vars.minSatiVoznja?.value ?? 0;
    const kandidatId = vars.kandidatId?.value;

    const newSati = current >= min ? current : current + 1;
    const terminPredlozak = kandidatId && newSati > current
      ? await this._predlozakTermina(kandidatId, 'voznja')
      : null;

    await this._req(`/task/${task.id}/complete`, {
      method: 'POST',
      body: { variables: { satiVoznja: { value: newSati, type: 'Integer' } } }
    });

    if (kandidatId) {
      if (newSati > current) {
        await this._evidentirajSat(kandidatId, 'voznja', newSati, terminPredlozak);
      } else {
        await this._updateSatiVoznja(kandidatId, newSati);
      }
    }

    return { satiVoznja: newSati };
  }

  async prijaviNaIspit(processInstanceId) {
    const task = await this._aktivniTask(processInstanceId);
    if (task.taskDefinitionKey !== 'Task_prijava') {
      throw new AppError('Proces nije u fazi prijave na ispit.', 409);
    }

    const vars = await this._req(`/process-instance/${processInstanceId}/variables`);
    const kandidatId = vars.kandidatId?.value;

    await this._req(`/task/${task.id}/complete`, { method: 'POST', body: {} });

    if (kandidatId) await this._updateStatus(kandidatId, 'Prijavljen ispit');
  }

  async unesiBrezultatIspita(processInstanceId, polozio) {
    const vars = await this._req(`/process-instance/${processInstanceId}/variables`);
    const kandidatId = vars.kandidatId?.value;

    await this._req('/message', {
      method: 'POST',
      body: {
        messageName: 'rezultatIspita',
        processInstanceId,
        processVariables: {
          polozio: { value: polozio, type: 'Boolean' }
        }
      }
    });

    if (kandidatId) {
      await this._updateStatus(kandidatId, polozio ? 'Polozio' : 'Aktivna nastava');
    }
  }

  async otkaziProces(processInstanceId) {
    await this._req(`/process-instance/${processInstanceId}`, { method: 'DELETE' });
  }
}
