import { createPool } from './pool.js';
import { config } from '../config/env.js';

const pool = createPool(config.databaseUrl);

await pool.query(`
  UPDATE kandidat SET odslusani_sati_teorija = 35, odslusani_sati_voznja = 12, status = 'Aktivna nastava'  WHERE id = 1;
  UPDATE kandidat SET odslusani_sati_teorija = 4,  odslusani_sati_voznja = 0,  status = 'Upisan'           WHERE id = 2;
  UPDATE kandidat SET odslusani_sati_teorija = 30, odslusani_sati_voznja = 20, status = 'Prijavljen ispit' WHERE id = 3;
  UPDATE kandidat SET odslusani_sati_teorija = 35, odslusani_sati_voznja = 24, status = 'Aktivna nastava'  WHERE id = 4;
  UPDATE kandidat SET odslusani_sati_teorija = 25, odslusani_sati_voznja = 9,  status = 'Aktivna nastava'  WHERE id = 5;
  UPDATE kandidat SET odslusani_sati_teorija = 10, odslusani_sati_voznja = 2,  status = 'Upisan'           WHERE id = 6;
`);

console.log('Kandidati resetirani na originalne vrijednosti.');
await pool.end();
