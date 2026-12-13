// В Git хранятся исходные наборы иллюстраций. Для PWA нужны отдельные WebP.
// Уже существующие файлы (в том числе замены художника) не перезаписываем.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { unzipSync } from 'fflate';

const source = fileURLToPath(new URL('../content/art/', import.meta.url));
const output = fileURLToPath(new URL('../public/img/', import.meta.url));
const safeName = /^(?:[0-9a-f]{14}|(?:scene|badge)-[a-zA-Z0-9_-]+)\.webp$/;
const seen = new Set();
let restored = 0;
mkdirSync(output, { recursive: true });
for (const file of readdirSync(source).filter(name => name.endsWith('.zip')).sort()) {
  const entries = unzipSync(readFileSync(join(source, file)), {
    filter(entry) {
      if (!safeName.test(entry.name) || seen.has(entry.name) || entry.originalSize > 8_388_608) {
        throw new Error('Проверьте файл иллюстраций в ' + file + ' — ' + entry.name);
      }
      seen.add(entry.name);
      return !existsSync(join(output, entry.name));
    }
  });
  for (const [name, data] of Object.entries(entries)) {
    const bytes = Buffer.from(data);
    if (bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WEBP') {
      throw new Error('Неверный заголовок WebP — ' + name);
    }
    writeFileSync(join(output, name), bytes, {flag:'wx'});
    restored++;
  }
}
if (restored) console.log('Распаковано иллюстраций в public/img — ' + restored);
