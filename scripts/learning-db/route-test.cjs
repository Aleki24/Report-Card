// Scratch runner with esbuild. Real route and providers, fake Clerk, RPC, S3 and PDF bytes.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const crypto = require('node:crypto');
const bytes = Buffer.from('%PDF-1.7 fixture');
const digest = crypto.createHash('sha256').update(bytes).digest('hex');
const mocks = {
  'server-only':'',
  '@clerk/nextjs/server':'export const auth=async()=>({userId:fixture.user});',
  '@/lib/supabase-admin':'export const createSupabaseAdmin=()=>({rpc:fixture.rpc});',
  '@aws-sdk/client-s3':`
    export class GetObjectCommand {constructor(input){this.input=input}}
    export class S3Client {send(command){return fixture.object(command.input)} destroy(){}}
  `,
};
(async()=>{
 const result=await require('esbuild').build({
  entryPoints:['src/app/api/learning-resources/[bookId]/pdf/route.ts'],
  platform:'node',bundle:true,write:false,plugins:[{name:'offline',setup(b){
    b.onResolve({filter:/.*/},a=>Object.hasOwn(mocks,a.path)?{path:a.path,namespace:'fixture'}:undefined);
    b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:mocks[a.path]}));
    b.onLoad({filter:/learning-pdf\.ts$/},a=>({loader:'ts',contents:fs.readFileSync(a.path,'utf8')
      .replace(/bytes: \d+, sha256: '[0-9a-f]*'/g,"bytes: "+bytes.length+", sha256: '"+digest+"'")}));
  }}],
 });
 const output={};
 new Function('module','require',result.outputFiles[0].text)(output,require);
 Object.assign(process.env,{LEARNING_R2_ACCOUNT:'0'.repeat(32),LEARNING_R2_BUCKET:'mock',LEARNING_R2_READ_ID:'mock',LEARNING_R2_READ_SECRET:'mock'});
 for(const [user,mode,expected,reads] of [
  [null,'none',401,0],['paid','disabled',503,0],['free','none',403,0],['paid','unknown',404,0],
  ['paid','error',503,0],['paid','expired',403,0],['paid','revoked',403,1],
  ['paid','tamper',503,1],['personal','ok',200,1],['student','ok',200,1]
 ]){
  process.env.LEARNING_PDF_DELIVERY = mode === 'disabled' ? '' : 'verified';
  let calls=0,count=0;
  const bookId=mode==='unknown'?'not-a-book':'g10-core-mathematics';
  global.fixture={user,rpc:async(name,args)=>{
    assert.equal(name,'learning_pdf_until');
    assert.deepEqual(args,{p_account:user});
    calls++;
    return {error:mode==='error',data:mode==='none'||(mode==='revoked'&&calls>1)?null:
      new Date(Date.now()+(mode==='expired'?-30000:30000)).toISOString()};
  },object:async({Key,Bucket})=>{
    count++;
    assert.equal(Bucket,'mock');
    assert.equal(Key,'learning/1.0.0-rc.5.2/'+bookId+'.pdf');
    return {ContentType:'application/pdf',ContentLength:bytes.length,
      Body:{transformToByteArray:async()=>mode==='tamper'?Buffer.alloc(bytes.length):bytes}};
  }};
  const response=await output.exports.GET(new Request('https://mock.invalid/?premium=true&school_id=other',
    {headers:{'x-account':'other'}}),{params:Promise.resolve({bookId})});
  assert.equal(response.status,expected,mode);
  assert.equal(count,reads);
  assert.match(response.headers.get('Cache-Control'),/private, no-store/);
  assert(!response.headers.get('Location'));
  if(expected===200){
   assert.equal(calls,2);
   assert.deepEqual(Buffer.from(await response.arrayBuffer()),bytes);
  } else assert.equal(response.body,null);
  console.log('PASS',user,mode,expected);
 }
})().catch(e=>{console.error(e);process.exitCode=1});
