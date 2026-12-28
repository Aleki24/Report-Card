import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { learningPdf } from '../src/lib/learning-pdf.ts';

const id = 'g10-core-mathematics';
const grant = { account: 'fixture', active: true, expiresAt: Date.now() + 60000 };
const identity = async () => grant.account;

test('anonymous, invalid, unconfigured, free, wrong owner, expired and revoked never reach storage', async () => {
  let reads = 0;
  for (const [status, book, options] of [
    [401, id, {identity: async () => null}], [404, '../'+id, {}], [404, 'constructor', {}],
    [503, id, {}], [503, id, {entitlement: async () => {throw Error()}}],
    ...[null, {...grant, account:'other'}, {...grant,expiresAt:0}, {...grant,expiresAt:Infinity},
      {...grant,active:false}].map(g => [403,id,{entitlement:async()=>g}]),
  ]) {
    const res = await learningPdf(book, { identity, ...options, readPrivate:async()=>{ reads++; } });
    assert.equal(res.status,status);
    assert.match(res.headers.get('Cache-Control'), /private, no-store/);
    assert.equal(res.body,null);
  }
  assert.equal(reads,0);
});
test('synthetic active account still needs verified private bytes', async () => {
  const options = {identity, entitlement: async()=>grant};
  assert.equal((await learningPdf(id,options)).status,503);
  assert.equal((await learningPdf(id,{...options,readPrivate:async()=>new ArrayBuffer(3137460)})).status,503);
});
test('offline release audit with synthetic grant and exact originals', {skip: !process.env.LEARNER_AUDIT_DIR}, async () => {
  for (const name of [id, 'g10-computer-studies']) {
    const data = readFileSync(process.env.LEARNER_AUDIT_DIR+'/'+name+'.pdf');
    const res = await learningPdf(name, {identity, entitlement:async()=>grant, readPrivate:async key=>{
      assert.equal(key,'learning/1.0.0-rc.5.1/'+name+'.pdf');
      return Uint8Array.from(data).buffer;
    }});
    assert.equal(res.status,200);
    assert.equal(res.headers.get('Content-Type'),'application/pdf');
    assert.match(res.headers.get('Content-Disposition'), /attachment/);
    assert.match(res.headers.get('Cache-Control'), /private, no-store/);
    assert.deepEqual(Buffer.from(await res.arrayBuffer()),data);
  }
});
