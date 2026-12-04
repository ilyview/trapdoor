import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export interface EcoRow { eco: string; name: string; san: string[] }

/** Strip move numbers like "1." and return the SAN list. */
export function pgnToSan(pgn: string): string[] {
  return pgn.split(/\s+/).filter((t) => t && !/^\d+\.(\.\.)?$/.test(t));
}

export function loadEco(): EcoRow[] {
  const dir = dirname(fileURLToPath(import.meta.url));
  const rows: EcoRow[] = [];
  for (const f of ['a', 'b', 'c', 'd', 'e']) {
    const text = readFileSync(join(dir, `${f}.tsv`), 'utf8');
    for (const line of text.split('\n').slice(1)) {
      if (!line.trim()) continue;
      const [eco, name, pgn] = line.split('\t');
      rows.push({ eco, name, san: pgnToSan(pgn) });
    }
  }
  return rows;
}
