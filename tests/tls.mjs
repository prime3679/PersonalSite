// The built site over https, as it is served live. Safari's engine takes
// upgrade-insecure-requests at its word on localhost too, so over plain http it
// loads no scripts and follows no links there.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'tls-'));
const file = (name) => join(dir, name);
execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=localhost', '-keyout', file('key'), '-out', file('cert')], { stdio: 'ignore' });
const [key, cert] = ['key', 'cert'].map((name) => readFileSync(file(name)));
rmSync(dir, { recursive: true });

https.createServer({ key, cert }, (asked, reply) => {
  const { method, url: path, headers } = asked;
  const on = http.request({ host: 'localhost', port: 4321, method, path, headers: { ...headers, host: 'localhost:4321' } }, (got) => {
    reply.writeHead(got.statusCode, got.headers);
    got.pipe(reply);
  });
  on.on('error', () => reply.writeHead(502).end());
  asked.pipe(on);
}).on('error', (why) => {
  if (why.code !== 'EADDRINUSE') throw why;
  // two runs at once on one machine: the other one has it up
  setInterval(() => {}, 1e9);
}).listen(4343, 'localhost');
