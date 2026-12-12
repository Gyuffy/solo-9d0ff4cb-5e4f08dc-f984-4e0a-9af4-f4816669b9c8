'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { solve } = require('./lib/solver');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const PUBLIC_DIR = path.join(__dirname, 'public');
const LIB_DIR = path.join(__dirname, 'lib');

const STATIC_FILES = new Map([
  ['/', { file: 'index.html', type: 'text/html; charset=utf-8' }],
  ['/index.html', { file: 'index.html', type: 'text/html; charset=utf-8' }],
  ['/styles.css', { file: 'styles.css', type: 'text/css; charset=utf-8' }],
  ['/app.js', { file: 'app.js', type: 'text/javascript; charset=utf-8' }],
  ['/solver.js', { file: 'solver.js', type: 'text/javascript; charset=utf-8', dir: LIB_DIR }],
  ['/session.js', { file: 'session.js', type: 'text/javascript; charset=utf-8', dir: LIB_DIR }],
]);

const MAX_BODY = 1024 * 1024;

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new Error('请求内容过大'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

async function handleSolve(req, res) {
  let data;
  try {
    const text = await readBody(req);
    data = JSON.parse(text);
  } catch (err) {
    sendJson(res, 400, { error: '请求不是有效的 JSON：' + err.message });
    return;
  }
  try {
    const result = solve({
      papers: data && data.papers,
      fixed: data && data.fixed,
    });
    sendJson(res, 200, result);
  } catch (err) {
    sendJson(res, 400, { error: err.message });
  }
}

function serveStatic(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const entry = STATIC_FILES.get(url.pathname);
  if (!entry) {
    sendJson(res, 404, { error: '未找到：' + url.pathname });
    return;
  }
  fs.readFile(path.join(entry.dir || PUBLIC_DIR, entry.file), (err, buf) => {
    if (err) {
      sendJson(res, 500, { error: '读取文件失败' });
      return;
    }
    res.writeHead(200, {
      'Content-Type': entry.type,
      'Content-Length': buf.length,
      'Cache-Control': 'no-store',
    });
    if (req.method === 'HEAD') res.end();
    else res.end(buf);
  });
}

const server = http.createServer((req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  if (req.method === 'POST' && pathname === '/api/solve') {
    handleSolve(req, res);
    return;
  }
  if (req.method === 'GET' || req.method === 'HEAD') {
    serveStatic(req, res);
    return;
  }
  sendJson(res, 405, { error: '不支持的请求方法' });
});

if (require.main === module) {
  server.listen(PORT, HOST, () => {
    console.log(`九宫格试印样排序展签服务已启动：http://${HOST}:${PORT}`);
  });
}

module.exports = { server };
