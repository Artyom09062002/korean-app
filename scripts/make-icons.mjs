// Иконки приложения из одного SVG. Запуск: node scripts/make-icons.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons');
mkdirSync(out, { recursive: true });

// Буква ㅎ из слова 한글, нарисованная линиями: не зависит от шрифтов на машине сборки.
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="#2952E3"/>
  <g fill="none" stroke="#FFFFFF" stroke-width="34" stroke-linecap="round">
    <path d="M214 142H298"/>
    <path d="M152 214H360"/>
    <circle cx="256" cy="324" r="64"/>
  </g>
</svg>`;

writeFileSync(join(out, 'icon.svg'), svg);
const sizes = { 'pwa-192.png': 192, 'pwa-512.png': 512, 'pwa-512-maskable.png': 512, 'apple-touch-icon.png': 180 };
for (const [name, size] of Object.entries(sizes)) {
  await sharp(Buffer.from(svg)).resize(size, size).png().toFile(join(out, name));
}
console.log('Иконки готовы:', Object.keys(sizes).join(', '));
