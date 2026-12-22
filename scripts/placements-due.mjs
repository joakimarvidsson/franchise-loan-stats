// Prints due=true when a live placement started or ended in the last few days, so the daily job rebuilds the
// site and the placement appears or disappears on time. Three days covers skipped scheduled runs.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

export function placementsDue(partners, today, days = 3) {
  const at = Date.parse(`${today}T00:00:00Z`);
  const recent = (day, offset) => {
    const age = (at - Date.parse(`${day}T00:00:00Z`)) / 864e5 - offset;
    return age >= 0 && age < days;
  };
  return partners.some((p) => p.status === 'live' && ((p.starts && recent(p.starts, 0)) || (p.ends && recent(p.ends, 1))));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { partners } = JSON.parse(fs.readFileSync(new URL('../partners.json', import.meta.url), 'utf-8'));
  console.log(`due=${placementsDue(partners, new Date().toISOString().slice(0, 10))}`);
}
