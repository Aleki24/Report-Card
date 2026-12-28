import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import * as pdf from 'pdf-lib';
function load(file, deps={}) {
    const out = {};
    const code = ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
    Function('exports','require',code)(out,name=>deps[name]??{});
    return out;
}
test('authorized archive, original fallback, school boundaries, watermark, audit and rollback', async () => {
    const doc = await pdf.PDFDocument.create();
    doc.addPage();
    const bytes = await doc.save();
    const key = 'demo/staged/test/paper.pdf';
    const sha = input => createHash('sha256').update(input).digest('hex');
    const log = [];
    let mode = 'ok', allowed = true, path = key;
    Object.assign(process.env, {R2_ACCESS_KEY_ID:'synthetic',R2_SECRET_ACCESS_KEY:'synthetic',R2_BUCKET:'skulbase',
        R2_ENDPOINT:'https://'+'a'.repeat(32)+'.r2.cloudflarestorage.com',R2_VERIFIED_ARCHIVE:'true',R2_EXAM_PIN:sha(key)+':'+sha(bytes)});
    const archive = load('src/lib/storage/exam-archive.ts',{'node:crypto':{createHash},'@aws-sdk/client-s3':{
        GetObjectCommand: class {constructor(input){this.input=input;}},
        S3Client: class {async send(cmd){
            log.push(cmd.input.Key);
            if (mode==='missing') throw Error('missing');
            return {ContentType:'application/pdf',ContentLength:bytes.length,
                Body:{transformToByteArray:()=>mode==='changed'?bytes.map((v,i)=>i===12?v^1:v):bytes}};
        }},
    }});
    const db = {from:()=>db, select:()=>db,eq:()=>db,maybeSingle:()=>({data:{first_name:'Synthetic'}}),
        storage:{from:()=>({download:()=>{log.push('original');return {data:new Blob([bytes])};}})}};
    const {GET} = load('src/app/api/academics/exam-papers/[id]/file/route.ts',{
        '@/lib/storage/exam-archive':archive,'next/server':{NextResponse:Response},
        '@/lib/platform/access':{route:(_,opts,fn)=>fn,HttpError:Error},
        '@/lib/platform/audit':{audit:(...args)=>log.push(args.at(-1).watermarked)},
        '@/lib/supabase-admin':{createSupabaseAdmin:()=>db},
        '@/lib/academics/exam-papers':{...load('src/lib/academics/exam-papers.ts'),canOpenFiles:()=>allowed},
        '@/lib/academics/exam-papers-server':{loadPaper:()=>({id:'demo',paper_path:path})},
        '@/lib/academics/watermark':load('src/lib/academics/watermark.ts',{'pdf-lib':pdf}),
    });
    const get=()=>GET({params:{id:'demo'},access:{schoolId:'demo',userId:'demo'},request:{nextUrl:new URL('https://example.invalid')}});
    const expected='exam-papers/legacy/'+key;
    const check=async (...events)=>{
        const res=await get();
        assert.equal(res.headers.get('cache-control'),'private, no-store');
        assert.ok((await pdf.PDFDocument.load(await res.arrayBuffer())).getPage(0).node.Contents());
        assert.deepEqual(log.splice(0),[...events,true]);
    };
    await check(expected);
    for(mode of ['missing','changed']) await check(expected,'original');
    path='other/staged/file.pdf';
    await assert.rejects(get(),/404/);
    path=key; allowed=false;
    await assert.rejects(get(),/403/);
    assert.equal(log.length,0);
    allowed=true; path='demo/new.pdf';
    await check('original');
    path=key; process.env.R2_VERIFIED_ARCHIVE='false';
    await check('original');
});

test('actual GET wrapper enforces module, permission, author and school before reading a paper', async () => {
    const next=await import('next/server.js');
    const zod=await import('zod');
    const paper={id:'demo',school_id:'north',status:'DRAFT',uploaded_by:'author',paper_path:'north/staged/demo.pdf'};
    let caller=null, disabled=false;
    const events=[];
    const doc=await pdf.PDFDocument.create(); doc.addPage();
    const bytes=await doc.save();
    const db={from(table){
        const filters={};
        return {select(){return this;},eq(k,v){filters[k]=v;return this;},
            get data(){return table==='school_modules'?[{module_key:'exam_papers',entitled:true,enabled:!disabled}]:[];},
            maybeSingle(){
                if(table==='users') return {data:{first_name:'Example'}};
                assert.equal(table,'exam_papers');
                assert.equal(filters.id,paper.id);
                return {data:filters.school_id===paper.school_id?paper:null};
            }};
    }};
    const deps={'next/server':next,'@/lib/supabase-admin':{createSupabaseAdmin:()=>db},
        '@/lib/auth-server':{getCaller:()=>caller},'./modules':load('src/lib/platform/modules.ts'),
        './permissions':load('src/lib/platform/permissions.ts'),zod};
    deps['@/lib/platform/access']=load('src/lib/platform/access.ts',deps);
    deps['@/lib/ops/zod-fields']=load('src/lib/ops/zod-fields.ts',deps);
    deps['@/lib/academics/exam-papers']=deps['./exam-papers']=load('src/lib/academics/exam-papers.ts');
    deps['@/lib/academics/exam-papers-server']=load('src/lib/academics/exam-papers-server.ts',deps);
    deps['@/lib/academics/watermark']=load('src/lib/academics/watermark.ts',{'pdf-lib':pdf});
    deps['@/lib/storage/exam-archive']={examArchive:()=>{events.push('read');return new Blob([bytes]);}};
    deps['@/lib/platform/audit']={audit:()=>events.push('audit')};
    const {GET}=load('src/app/api/academics/exam-papers/[id]/file/route.ts',deps);
    const request=()=>GET(new next.NextRequest('https://school.invalid/api/academics/exam-papers/demo/file'),{params:Promise.resolve({id:paper.id})});
    assert.equal((await request()).status,401);
    caller={schoolId:'north',userId:'author',role:'STUDENT'};
    assert.equal((await request()).status,403);
    caller.role='SUBJECT_TEACHER'; disabled=true;
    assert.equal((await request()).status,404);
    disabled=false; caller.schoolId='south';
    assert.equal((await request()).status,404);
    caller.schoolId='north'; caller.userId='other';
    assert.equal((await request()).status,403);
    assert.deepEqual(events,[]);
    caller.userId='author';
    const result=await request();
    assert.equal(result.status,200);
    assert.equal(result.headers.get('content-type'),'application/pdf');
    assert.deepEqual(events,['read','audit']);
});
