const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const cmd = process.argv[2];

// Keep the interactive documentation available on installations without public Internet.
if (cmd === 'dev' || cmd === 'build') {
  const source = path.dirname(require.resolve('swagger-ui-dist/package.json'));
  const vendor = path.resolve(__dirname, '../public/vendor/swagger-ui');
  fs.mkdirSync(vendor, { recursive: true });
  for (const file of ['swagger-ui-bundle.js', 'swagger-ui.css', 'LICENSE', 'swagger-ui-bundle.js.LICENSE.txt']) {
    fs.copyFileSync(path.join(source, file), path.join(vendor, file));
  }
}

// 依次尝试可能的路径：项目根目录 → Docker 路径
const candidates = [
  path.resolve(__dirname, '../../.env'),
  '/app/.env',
];
let envPath = null;
for (const c of candidates) {
  if (fs.existsSync(c)) { envPath = c; break; }
}

let port = '3200';
let host = 'localhost';
const env = { ...process.env };
if (envPath) {
  const text = fs.readFileSync(envPath, 'utf8');
  for (const line of text.split('\n')) {
    const s = line.trim();
    if (!s || s.startsWith('#')) { continue; }
    const i = s.indexOf('=');
    if (i <= 0) { continue; }
    const k = s.slice(0, i).trim();
    const v = s.slice(i + 1).trim();
    if (k === 'FRONTEND_PORT') { port = v; }
    else if (k === 'FRONTEND_HOST') { host = v; }
    else { env[k] = v; }
  }
}

// 使用固定的绝对路径调用可执行文件，避免经 PATH 解析到可被篡改的命令（S4036）
const node = process.execPath;
const nextBin = require.resolve('next/dist/bin/next');

function run(args) {
  const r = spawnSync(node, args, { stdio: 'inherit', env });
  if (r.error) throw r.error;
  if (r.status !== 0) process.exit(r.status ?? 1);
}

function resolveNpxCli() {
  const nodeDir = path.dirname(node);
  const candidates = [
    path.join(nodeDir, 'node_modules', 'npm', 'bin', 'npx-cli.js'),
    path.join(nodeDir, '..', 'lib', 'node_modules', 'npm', 'bin', 'npx-cli.js'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  throw new Error('未找到 npx-cli.js，请确认 Node/npm 安装完整');
}

if (cmd === 'build') {
  run([nextBin, 'build']);
  require('./seo-pages.cjs').writePages(path.resolve(__dirname, '../dist'));
} else if (cmd === 'start') {
  // 生产环境用 serve 托管静态文件（output: 'export' 生成 dist/）
  run([resolveNpxCli(), 'serve', 'dist', '-c', 'serve.json', '-p', port, '--no-clipboard']);
} else {
  run([nextBin, cmd, '-H', host, '-p', port]);
}
