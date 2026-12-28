// Synthetic isolated Preview only. Do not merge or promote.
require('./verify-isolated-preview.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const pages = '.next/server/pages';
const resources = 'public/learning-resources';
assert(!fs.existsSync(resources));
const files = fs.readdirSync(pages);
for (const route of ['learning-resources','exams','teacher-tools']) {
  const html = fs.readFileSync(path.join(pages,route+'.html'),'utf8');
  for (const link of ['learning-resources','exams','teacher-tools']) assert(html.includes('href="/'+link+'"'));
  assert(!/clerk\.invalid|supabase\.invalid|href="\/(login|checkout|signup)|<form\b|\/api\/|\.pdf"/i.test(html));
  if (route === 'learning-resources') assert(html.includes('No textbooks have been published'));
}
assert(files.includes('learning-resources.json'));
assert.deepEqual(JSON.parse(fs.readFileSync(path.join(pages,'learning-resources.json'),'utf8')).pageProps.books, []);
assert(fs.readFileSync('.next/server/app/index.html','utf8').includes('href="/learning-resources"'));
console.log('Public catalog HTML, homepage entry, empty SSG data, distinct exams and teacher tools verified');
const {spawn} = require('node:child_process');
const server = spawn(process.execPath, [require.resolve('next/dist/bin/next'),'start','-H','127.0.0.1','-p','3419'], {stdio:'ignore'});
async function smoke() {
  const base = 'http://127.0.0.1:3419';
  for(let i=0;i<60;i++){
    try {
      const index = await fetch(base+'/learning-resources',{redirect:'manual'});
      assert.equal(index.status,200);
      break;
    } catch(err) {
      if (i===59 || server.exitCode!==null) throw err;
      await new Promise(r=>setTimeout(r,500));
    }
  }
  for(const route of ['/learning-resources','/exams','/teacher-tools','/learning-resources/draft']) {
    const res=await fetch(base+route,{redirect:'manual',signal:AbortSignal.timeout(10000)});
    assert.equal(res.status,route.endsWith('/draft')?404:200);
    if(res.ok) {
      assert(!res.headers.has('set-cookie'));
      const text=await res.text();
      assert(text.includes('href="/learning-resources"'));
      assert(!text.includes('href="/login"'));
    }
    console.log('Signed-out local HTTP on Vercel build output',route,res.status);
  }
}
smoke().catch(()=>{console.error('Isolated HTTP smoke failed');process.exitCode=1;}).finally(()=>server.kill());
