import {setTimeout,clearTimeout} from 'node:timers';

export function ensureChildrenExited(results) {
  if(results.some(result=>result.status==='rejected'))throw Error('Worker exit unconfirmed; account preserved for diagnosis');
}

export async function terminateChild(child) {
  if(child.exitCode!==null||child.signalCode!==null)return;
  await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{child.off('exit',exited);reject(Error('Child exit unconfirmed; preserve fixture without cleanup'));},10000);
    function exited(){clearTimeout(timer);resolve();}
    child.once('exit',exited);
    child.kill('SIGKILL');
  });
  if(child.exitCode===null&&child.signalCode===null)throw Error('Child still active; fixture cleanup forbidden');
}
