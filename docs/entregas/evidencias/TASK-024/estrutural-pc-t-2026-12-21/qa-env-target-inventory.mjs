/* global process, console */
import { URL } from 'node:url';

const entries = Object.entries(process.env)
  .filter(([name, value]) => /(?:DATABASE|POSTGRES|PGURL)/i.test(name) && typeof value === 'string' && value.length > 0)
  .flatMap(([name, value]) => {
    try {
      const url = new URL(value);
      return [{ name, protocol: url.protocol, host: url.hostname, port: url.port || null,
        database: url.pathname.slice(1), user: decodeURIComponent(url.username) }];
    } catch {
      return [{ name, format: 'not a URL' }];
    }
  });
console.log(JSON.stringify(entries));
