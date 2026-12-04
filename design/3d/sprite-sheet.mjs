import sharp from 'sharp';
const dir = process.argv[2], out = process.argv[3];
const codes = ['wK','wQ','wR','wB','wN','wP','bK','bQ','bR','bB','bN','bP'];
const S = 120, comps = [];
const sq = (c) => sharp({ create: { width: S, height: S, channels: 4, background: c } }).png().toBuffer();
const L = await sq('#a1978c'), D = await sq('#4d4640');
for (let row = 0; row < 2; row++) for (let i = 0; i < 12; i++) {
  const x = i * S, y = row * S, dark = (i + row) % 2 === 1;
  comps.push({ input: dark ? D : L, left: x, top: y });
  comps.push({ input: await sharp(`${dir}/${codes[i]}.png`).resize(S, S).toBuffer(), left: x, top: y });
}
await sharp({ create: { width: S * 12, height: S * 2, channels: 4, background: '#0b0a0a' } }).composite(comps).png().toFile(out);
