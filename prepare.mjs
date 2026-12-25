import { mkdirSync, copyFileSync, readFileSync, writeFileSync } from 'node:fs'
mkdirSync('public/ocr', { recursive: true })
for (const name of ['tesseract-core-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js']) {
  copyFileSync('node_modules/tesseract.js-core/' + name, 'public/ocr/' + name)
}
copyFileSync('node_modules/tesseract.js/dist/worker.min.js', 'public/ocr/worker.min.js')
copyFileSync(
  'node_modules/@tesseract.js-data/tur/4.0.0_best_int/tur.traineddata.gz',
  'public/ocr/tur.traineddata.gz',
)
const notices = [
  'react',
  'react-dom',
  'idb',
  'lucide-react',
  '@fontsource-variable/manrope',
  'tesseract.js',
  'tesseract.js-core',
  'pdfjs-dist',
  'zxing-wasm',
].map((name) => {
  const license = name === 'tesseract.js' ? 'LICENSE.md' : 'LICENSE'
  return name + '\n\n' + readFileSync('node_modules/' + name + '/' + license, 'utf8')
})
writeFileSync('public/licenses.txt', notices.join('\n\n'))
