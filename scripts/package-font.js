import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { brotliCompressSync, constants } from 'node:zlib';

// Keep each binary ConfigMap comfortably below Kubernetes' 1 MiB limit.
const compressed = brotliCompressSync(readFileSync('public/Huninn-Regular.ttf'), {
  params: { [constants.BROTLI_PARAM_QUALITY]: 9 },
});
const chunkSize = 650000;
if (compressed.length > chunkSize * 4) throw new Error('Font exceeds four ConfigMaps');
mkdirSync('k8s/font', { recursive: true });
for (let i = 0; i < 4; i++) {
  writeFileSync(
    `k8s/font/huninn-${i}.part`,
    compressed.subarray(i * chunkSize, (i + 1) * chunkSize),
  );
}
