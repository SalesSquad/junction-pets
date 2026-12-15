import { once } from 'node:events';
import http from 'node:http';
import { createRelay } from '../relay/server.mjs';
export async function makeRequest(path, headers = {}) {
  const server = createRelay({ butlerLiveDonorReceiptPath: path ?? '' });
  server.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const req = http.get({ hostname: '127.0.0.1', port: server.address().port, path: '/api/health?receipt=%2Fother', headers });
    const [res] = await once(req, 'response');
    const bytes = [];
    for await (const chunk of res) bytes.push(chunk);
    if (res.statusCode !== 200) throw new Error('unexpected health response');
    return JSON.parse(Buffer.concat(bytes));
  } finally { await new Promise((resolve) => server.close(resolve)); }
}
