import { BookCheck, Car, ClipboardCheck, ExternalLink, PlayCircle, RefreshCw, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';

function ProgressBar({ value, max, label }) {
  const done = value >= max;
  const pct  = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div className="progress-wrap">
      <div className="progress-label">
        <span>{label}</span>
        <span style={{ color: done ? '#2d7a4f' : undefined, fontWeight: done ? 600 : 400 }}>
          {value}/{max}h {done ? '✓' : ''}
        </span>
      </div>
      <div className="progress-track">
        <div
          className="progress-fill"
          style={{ width: `${pct}%`, background: done ? '#2d7a4f' : '#4a90d9' }}
        />
      </div>
    </div>
  );
}

const FAZA_STYLE = {
  Task_teorija: { text: 'Evidencija teorije', color: '#4a90d9' },
  Task_voznja:  { text: 'Evidencija vožnje',  color: '#e67e22' },
  Task_prijava: { text: 'Prijava na ispit',  color: '#8e44ad' },
  null:         { text: 'Čeka rezultat',     color: '#c0392b' }
};

function FazaBadge({ taskKey }) {
  const s = FAZA_STYLE[taskKey] ?? FAZA_STYLE[null];
  return <span className="faza-badge" style={{ background: s.color }}>{s.text}</span>;
}

function ProcesKartica({ proces, onAction, busy }) {
  const [polozio, setPolozio] = useState(true);

  const teorijaDone = proces.satiTeorija >= proces.minSatiTeorija;
  const voznjaDone  = proces.satiVoznja  >= proces.minSatiVoznja;

  return (
    <div className="proces-kartica">
      <div className="proces-header">
        <div>
          <strong>{proces.kandidatIme}</strong>
          <FazaBadge taskKey={proces.taskKey} />
        </div>
        <button
          className="danger icon-btn"
          title="Otkaži proces"
          disabled={busy}
          onClick={() => onAction('cancel', proces.id)}
        >
          <Trash2 size={15} />
        </button>
      </div>

      <div className="proces-progress">
        <ProgressBar value={proces.satiTeorija} max={proces.minSatiTeorija} label="Teorija" />
        <ProgressBar value={proces.satiVoznja}  max={proces.minSatiVoznja}  label="Vožnja"  />
      </div>

      <div className="proces-actions">
        {proces.taskKey === 'Task_teorija' && (
          <button disabled={busy} onClick={() => onAction('termin-teorija', proces.id)}>
            <BookCheck size={15} />
            {teorijaDone ? 'Zaključi teoriju →' : `Evidentiraj +1h teorije (${proces.satiTeorija}/${proces.minSatiTeorija})`}
          </button>
        )}

        {proces.taskKey === 'Task_voznja' && (
          <button disabled={busy} onClick={() => onAction('termin-voznja', proces.id)}>
            <Car size={15} />
            {voznjaDone ? 'Zaključi vožnju →' : `Evidentiraj +1h vožnje (${proces.satiVoznja}/${proces.minSatiVoznja})`}
          </button>
        )}

        {proces.taskKey === 'Task_prijava' && (
          <button disabled={busy} onClick={() => onAction('prijava-ispit', proces.id)}>
            <ClipboardCheck size={15} /> Prijavi na ispit
          </button>
        )}

        {proces.taskKey === null && (
          <div className="rezultat-row">
            <select
              value={String(polozio)}
              onChange={(e) => setPolozio(e.target.value === 'true')}
              disabled={busy}
            >
              <option value="true">Položio</option>
              <option value="false">Nije položio</option>
            </select>
            <button disabled={busy} onClick={() => onAction('rezultat-ispita', proces.id, { polozio })}>
              Unesi rezultat
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function StarterForm({ onStart, busy }) {
  const [kandidati, setKandidati] = useState([]);
  const [kandidatId, setKandidatId] = useState('');

  useEffect(() => {
    api.kandidati().then(setKandidati).catch(() => {});
  }, []);

  function handleSubmit(e) {
    e.preventDefault();
    if (kandidatId) {
      onStart(Number(kandidatId));
      setKandidatId('');
    }
  }

  return (
    <form className="starter-form" onSubmit={handleSubmit}>
      <select value={kandidatId} onChange={(e) => setKandidatId(e.target.value)} required disabled={busy}>
        <option value="">Odaberi kandidata…</option>
        {kandidati.map((k) => (
          <option key={k.id} value={k.id}>{k.label}</option>
        ))}
      </select>
      <button type="submit" disabled={busy || !kandidatId}>
        <PlayCircle size={15} /> Pokreni proces
      </button>
    </form>
  );
}

export function ProcesiPage() {
  const [procesi, setProcesi] = useState([]);
  const [message, setMessage] = useState('');
  const [error,   setError]   = useState('');
  const [busy,    setBusy]    = useState(false);

  async function load() {
    setProcesi(await api.listProcesi());
  }

  useEffect(() => {
    load().catch((err) => setError(err.message));
  }, []);

  async function run(fn, successMsg) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await fn();
      if (successMsg) setMessage(successMsg);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function handleStart(kandidatId) {
    run(() => api.pokreniProces(kandidatId), 'Proces pokrenut.');
  }

  function handleAction(action, processId, payload = {}) {
    const msgs = {
      'termin-teorija':  'Sat teorije evidentiran i upisan u termine.',
      'termin-voznja':   'Sat vožnje evidentiran i upisan u termine.',
      'prijava-ispit':   'Kandidat prijavljen na ispit. Proces čeka rezultat.',
      'rezultat-ispita': 'Rezultat ispita unesen.',
      'cancel':          'Proces otkazan.'
    };
    run(() => api.procesAkcija(action, processId, payload), msgs[action] ?? 'Akcija izvršena.');
  }

  return (
    <section className="workspace">
      <header className="page-header">
        <div>
          <p className="eyebrow">SUA · Camunda BPM</p>
          <h1>Procesi osposobljavanja</h1>
        </div>
        <div className="header-actions">
          <a
            className="secondary-link"
            href="http://localhost:8080/camunda/app/cockpit/default/#/processes"
            target="_blank"
            rel="noreferrer"
          >
            <ExternalLink size={16} />
            Camunda Cockpit
          </a>
          <button
            onClick={() => load().catch((err) => setError(err.message))}
            disabled={busy}
            title="Osvježi"
          >
            <RefreshCw size={17} />
          </button>
        </div>
      </header>

      <div className="procesi-starter">
        <p className="eyebrow">Novi proces</p>
        <StarterForm onStart={handleStart} busy={busy} />
        <p className="procesi-hint">
          Kandidati koji već imaju dovoljno sati teorije ili vožnje automatski preskaču te faze.
        </p>
      </div>

      {message && <div className="notice">{message}</div>}
      {error   && <div className="error">{error}</div>}

      {procesi.length === 0 ? (
        <p className="empty-state">Nema aktivnih procesa. Pokreni novi gore.</p>
      ) : (
        <div className="procesi-grid">
          {procesi.map((p) => (
            <ProcesKartica key={p.id} proces={p} onAction={handleAction} busy={busy} />
          ))}
        </div>
      )}
    </section>
  );
}
