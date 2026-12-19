import {URL} from 'node:url';
import {mkdirSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';

// A separate directory for every invocation preserves successes, failures and partial screenshots.
const invocation = `${new Date().toISOString().replaceAll(':','-')}-${randomUUID()}`;
const directory = fileURLToPath(new URL(`qa-runs/${invocation}/`,import.meta.url));
mkdirSync(directory,{recursive:true});
export function evidencePath(name) {
  if(!/^qa-[a-zA-Z0-9_.-]+\.(json|png)$/.test(name))throw Error('Invalid QA artifact basename');
  return join(directory,name);
}
