// Angular ne čita env promenljive, pa se adresa servera upisuje pre build-a.
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const TARGET = new URL('../src/environments/environment.prod.ts', import.meta.url);

/** Vraća adresu bez kose crte na kraju, jer se na nju dodaju putanje. */
export function parseApiUrl(value) {
  const text = value?.trim();
  if (!text) {
    throw new Error('API_URL nije podešen. Upiši adresu backenda, npr. https://api.example.com');
  }
  if (!URL.canParse(text)) {
    throw new Error(`API_URL nije ispravna adresa: ${text}`);
  }
  const url = new URL(text);
  const isLocal = url.protocol === 'http:' && url.hostname === 'localhost';
  if (url.protocol !== 'https:' && !isLocal) {
    throw new Error('API_URL mora da počinje sa https://');
  }
  if (url.pathname !== '/' || url.search || url.hash || url.username) {
    throw new Error('API_URL sadrži samo domen, bez putanje');
  }
  return url.origin;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const apiUrl = parseApiUrl(process.env.API_URL);
    writeFileSync(
      TARGET,
      `/** Upisano iz API_URL; vidi scripts/set-api-url.mjs. */
export const environment = {
  apiUrl: '${apiUrl}',
};
`,
    );
    console.log(`Frontend koristi backend na adresi ${apiUrl}`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
