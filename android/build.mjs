import path from 'node:path'
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { fileURLToPath } from 'node:url'
const root = fileURLToPath(new URL('../', import.meta.url))
const [toolDir, jarFile, buildDir, outFile] = process.argv.slice(2).map((p) => path.resolve(p))
if (!outFile) throw Error('node android/build.mjs <build-tools> <android.jar> <build-dir> <out.apk>')
const jdk = process.env.JAVA_HOME ? path.join(process.env.JAVA_HOME, 'bin') : ''
const run = (program, ...args) => execFileSync(program, args, { stdio: 'inherit', cwd: buildDir })
const tool = (name) => path.join(toolDir, name + (process.platform === 'win32' ? '.exe' : ''))
const java = path.join(jdk, 'java')
const android = path.join(root, 'android')
const link = (...args) => run(tool('aapt2'), ...args)
for (const dir of ['res/drawable', 'classes'])
  fs.mkdirSync(path.join(buildDir, dir), { recursive: true })
fs.copyFileSync(path.join(root, 'public/small.png'), path.join(buildDir, 'res/drawable/icon.png'))
link('compile', '--dir', 'res', '-o', 'resources.zip')
link(
  'link',
  '-I',
  jarFile,
  '--manifest',
  path.join(android, 'AndroidManifest.xml'),
  '-o',
  'app.apk',
  'resources.zip',
)
run(
  path.join(jdk, 'javac'),
  '-encoding',
  'UTF-8',
  '--release',
  '11',
  '-cp',
  jarFile,
  '-d',
  'classes',
  path.join(android, 'PhotoProvider.java'),
  path.join(android, 'PdfDownload.java'),
  path.join(android, 'InvoiceFolder.java'),
  path.join(android, 'MainActivity.java'),
)
run(path.join(jdk, 'jar'), 'cf', 'classes.jar', '-C', 'classes', '.')
run(
  java,
  '-cp',
  path.join(toolDir, 'lib/d8.jar'),
  'com.android.tools.r8.D8',
  '--min-api',
  '26',
  '--lib',
  jarFile,
  '--output',
  '.',
  'classes.jar',
)
// jar normalizes nested asset paths to forward slashes on Windows.
const staging = fs.mkdtempSync(path.join(buildDir, 'bundle-'))
fs.cpSync(path.join(root, 'dist'), path.join(staging, 'assets'), { recursive: true })
run(path.join(jdk, 'jar'), 'uf', 'app.apk', 'classes.dex', '-C', staging, 'assets')
fs.rmSync(staging, { recursive: true })
run(tool('zipalign'), '-f', '4', 'app.apk', 'aligned.apk')
if (!fs.existsSync(path.join(buildDir, 'signing.p12'))) {
  fs.writeFileSync(path.join(buildDir, 'signing.pass'), randomBytes(28).toString('hex'), {
    flag: 'wx',
    mode: 0o600,
  })
  run(
    path.join(jdk, 'keytool'),
    '-genkeypair',
    '-alias',
    'hanimeli',
    '-keystore',
    'signing.p12',
    '-storetype',
    'PKCS12',
    '-storepass:file',
    'signing.pass',
    '-keyalg',
    'RSA',
    '-keysize',
    '3072',
    '-validity',
    '10000',
    '-dname',
    'CN=Hanimeli Pizza',
  )
}
const signer = path.join(toolDir, 'lib/apksigner.jar')
run(
  java,
  '-jar',
  signer,
  'sign',
  '--ks',
  'signing.p12',
  '--ks-pass',
  'file:signing.pass',
  '--v4-signing-enabled',
  'false',
  '--out',
  outFile,
  'aligned.apk',
)
run(java, '-jar', signer, 'verify', '--verbose', outFile)
