import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { S3Client } from '@aws-sdk/client-s3';
import { migrate } from './storage-copy.mjs';
import { objects } from '../src/lib/storage/r2.ts';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

test('inventory, interruption, retry, mismatch and exact key preservation', async () => {
    const Key = 'é/📂//100% +?#.jpg';
    const payload = Buffer.from('synthetic');
    const Contents = [{ Key, Size: payload.length, ETag: 'opaque-7' }];
    let reads = 0;
    const source = { async send({input}) {
        if (!input.Bucket) return {Buckets: [{Name:'photos'}]};
        if (!input.Key) return input.ContinuationToken ? { Contents } : {IsTruncated:true, NextContinuationToken:'second'};
        assert.equal(input.Key, Key);
        assert.equal(input.IfMatch, 'opaque-7');
        reads++;
        return {Body:Readable.from([payload]), ContentType:'image/jpeg', Metadata:{test:'1'}};
    }};
    const rows = [];
    const record = row => rows.push(row);
    const dry = await migrate(source, null, record);
    assert.equal(dry.photos.bytes, 9);
    assert.equal(reads, 0);
    let stored;
    const destination = () => ({
        async put(key, bytes) {
            assert.equal(key, 'legacy/' + Key);
            if (stored) throw {$metadata:{httpStatusCode:412}};
            stored = bytes;
        },
        async get() { return {Body:Readable.from([stored]), ContentType:'image/jpeg', Metadata:{test:'1'}}; }
    });
    await assert.rejects(migrate(source, destination, () => {throw Error('interrupted')}));
    await migrate(source, destination, record);
    await migrate(source, destination, record);
    assert.equal(rows[1].sha, rows[2].sha);
    stored = Buffer.from('different');
    await assert.rejects(migrate(source, destination, record), /conflict/);
    assert.equal(stored.toString(), 'different');
});

test('presigned PUT binds size, type, create-only and cache policy', async () => {
    const client = new S3Client({region:'auto',endpoint:'http://localhost:9999',forcePathStyle:true,
        credentials:{accessKeyId:'test',secretAccessKey:'test'},requestChecksumCalculation:'WHEN_REQUIRED'});
    const store = objects('exam-papers',client,'test');
    const signed = await store.signPut('school/a.pdf','application/pdf',15728640);
    const params = new URL(signed.uploadUrl).searchParams;
    assert.equal(params.get('X-Amz-Expires'),'180');
    for (const name of ['content-length','content-type','cache-control','if-none-match'])
        assert.ok(params.get('X-Amz-SignedHeaders').split(';').includes(name), name);
    assert.equal(signed.headers['If-None-Match'],'*');
    assert.throws(() => store.get('tenant/../another'));
    assert.equal(new URL(await store.signGet('x')).searchParams.get('X-Amz-Expires'),'120');
});

function load(file, deps, fetch) {
    const code = ts.transpileModule(readFileSync(file, 'utf8'), {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
    const out = {};
    Function('exports','require','fetch',code)(out, name => deps[name] ?? {}, fetch);
    return out;
}

test('browser sends raw bytes only for v2, legacy multipart unchanged, expired PUT fails', async () => {
    const requests = [];
    const api = load('src/lib/upload-client.ts',{},async (_, req) => { requests.push(req); return {ok: requests.length < 3}; });
    const file = new File([new Uint8Array(10485760)], 'test.pdf');
    const target = {uploadUrl:'local',type:'application/pdf',headers:{'Content-Type':'application/pdf'}};
    assert.ok(await api.putSignedFile({...target,protocol:'raw-v2'},file));
    assert.equal(requests[0].body,file);
    assert.ok(await api.putSignedFile(target,file));
    assert.equal(requests[1].headers['x-upsert'],'false');
    assert.equal(requests[1].body.get('').size,file.size);
    assert.equal(await api.putSignedFile({...target,protocol:'raw-v2'},file),false);
});
test('tenant, owner, size and malformed references rejected before storage', async () => {
    process.env.STORAGE_APP_ORIGIN = 'https://test.invalid';
    const hw = load('src/lib/storage/homework.ts',{'../attachments': {attachmentTypeOf:()=> 'application/pdf'},'./owner':{ownerTag:()=> 'a'.repeat(64)}});
    const key = 'school/' + 'a'.repeat(64) + '/10485761/' + crypto.randomUUID() + '/test.pdf';
    const url = hw.reference(key);
    assert.equal(await hw.claimHomework(url,'other','user'), false);
    assert.equal(await hw.claimHomework(url,'school','user'), false);
    assert.equal(await hw.claimHomework(url.replace('10485761','9').replace('aaaa','bbbb'),'school','user'), false);
    assert.equal(await hw.claimHomework(url+'?extra','school','user'), false);
});

test('Expo putSigned honors both contracts and native array buffers', async () => {
    const requests = [];
    const mobile = load('mobile/lib/api.ts', {
        react: {useMemo: f => f(), useRef: current => ({current})},
        '@clerk/clerk-expo': { useAuth: () => ({}) },
        'react-native': { Platform: {OS:'web'} },
        'expo-file-system': { File: class { async arrayBuffer() {return new ArrayBuffer(15728640);} } },
    }, async (_,req) => {requests.push(req); return {ok:true};});
    const api = mobile.useApi();
    const target = {type:'application/pdf',headers:{},uploadUrl:'local'};
    await api.putSigned({...target,protocol:'raw-v2'}, {uri:'local'});
    assert.equal(requests[0].body.byteLength,15728640);
    assert.equal(requests[0].headers['x-upsert'],undefined);
    await api.putSigned(target, {name:'test.pdf',blob:new Blob(['test'])});
    assert.equal(requests[1].headers['x-upsert'],'false');
    assert.equal(await requests[1].body.get('').text(),'test');
});
test('homework signing limits and coordinated version gate', async () => {
    const attachments = load('src/lib/attachments.ts',{});
    const {z} = await import('zod');
    const { POST } = load('src/app/api/school/upload/sign/route.ts',{
        zod:{z},'next/server':{ NextResponse:Response },
        '@/lib/attachments':attachments,'@/lib/assignments':{ASSIGNMENT_UPLOAD_MAX_BYTES:10485760},
        '@/lib/supabase-admin':{createSupabaseAdmin:()=>({storage:{from:()=>({
            createSignedUploadUrl:()=>({data:{signedUrl:'legacy'}}),getPublicUrl:()=>({data:{publicUrl:'legacy-url'}})
        })}})},
        '@/lib/upload-server':{signedUploadHeaders:()=>({}),uploaderSchool:()=>({schoolId:'school',role:'STUDENT',userId:'me'}),attachmentTarget:()=>({path:'file.pdf'})},
        '@/lib/storage/homework':{reference:key=>key},'@/lib/storage/owner':{ownerTag:()=> 'id'},
        '@/lib/storage/r2':{objects:()=>({signPut:()=>({protocol:'raw-v2'})})},
    });
    const request = (size,protocol) => POST({json:async()=>({name:'file.pdf',type:'application/pdf',size,protocol})});
    process.env.R2_HOMEWORK='false';
    assert.equal((await (await request(5)).json()).uploadUrl,'legacy');
    process.env.R2_HOMEWORK='true';
    assert.equal((await request(5)).status,426);
    assert.equal((await request(10485761,2)).status,400);
    assert.equal((await (await request(10485760,2)).json()).protocol,'raw-v2');
    process.env.R2_HOMEWORK='false';
});

test('exam signatures, role-gated upload handler and maximum size',async () => {
    const papers = load('src/lib/academics/exam-papers.ts',{});
    assert.ok(papers.bytesMatchPaperType(Buffer.from('%PDF-1.6'),'paper.pdf'));
    assert.equal(papers.bytesMatchPaperType(Buffer.from('<html>'),'paper.pdf'),false);
    const {z} = await import('zod');
    const {POST} = load('src/app/api/academics/exam-papers/upload-url/route.ts',{
        zod:{z},'next/server':{NextResponse:Response},'@/lib/academics/exam-papers':papers,
        '@/lib/platform/access':{route:(_,opts,fn)=>{assert.equal(opts.module,'exam_papers');return fn;},HttpError: Error},
        '@/lib/academics/exam-papers-server':{paperFileType:()=> 'application/pdf',stagedPaperPath:()=> 'school/staged/test',stagedField:()=> 'paper_upload'},
        '@/lib/storage/r2':{objects:()=>({signPut:()=>({protocol:'raw-v2'})})},'@/lib/storage/owner':{ownerTag:()=> 'owner'},
    });
    process.env.R2_EXAMS='true';
    const send = size => POST({access:{userId:'me',schoolId:'school'},request:{json:async()=>({name:'file.pdf',kind:'paper',protocol:2,size})}});
    await assert.rejects(send(15728641),/400/);
    assert.equal((await (await send(15728640)).json()).data.path,'school/r2/owner/15728640/test');
});

test('rollback disables historical archive reads without requiring credentials',async () => {
    const {historical} = await import('../src/lib/storage/r2.ts');
    process.env.R2_VERIFIED_ARCHIVE='false';
    assert.equal(await historical('exam-papers','school/file.pdf',15),null);
});

test('photo upload validates 2 MiB, tenant scope and real image bytes, PDF embeds inline logo', async () => {
    const sharp = (await import('sharp')).default;
    const {PDFDocument} = await import('pdf-lib');
    const png = await sharp({create:{width:8,height:8,channels:3,background:'red'}}).png().toBuffer();
    const db = { from:()=>({select(){return this;},eq(){return this;},maybeSingle:()=>({data:{role:'ADMIN',school_id:'school'}})}) };
    const writes = [];
    const {POST} = load('src/app/api/admin/upload-photo/route.ts',{
        'next/server':{NextResponse:Response},'@clerk/nextjs/server':{auth:()=>({userId:'me'})},
        '@/lib/supabase-admin':{createSupabaseAdmin:()=>db},'file-type':await import('file-type'),
        '@/lib/storage/photos':{photoReference:key=>key},'@/lib/storage/owner':{ownerTag:()=> 'tag'},
        '@/lib/storage/r2':{objects:()=>({put:(...args)=>writes.push(args)})},
    });
    process.env.R2_PHOTOS='true';
    const send = bytes => POST({formData:async()=>({get:()=>new File([bytes],'a.png',{type:'image/png'})})});
    assert.equal((await send(Buffer.alloc(2097153))).status,400);
    assert.equal((await send(Buffer.from('fake image content'))).status,400);
    assert.equal((await send(png)).status,200);
    assert.equal(writes.length,1);
    assert.match(writes[0][0],/^school\/tag_/);
    const report = load('src/lib/pdf/reportSchool.ts',{});
    const fields = report.reportSchoolFields({logo_url:'data:image/png;base64,'+png.toString('base64')});
    const pdf = await PDFDocument.create();
    const page = pdf.addPage();
    page.drawImage(await pdf.embedPng(fields.schoolLogoUrl));
    page.drawImage(await pdf.embedPng(writes[0][1]));
    assert.equal((await PDFDocument.load(await pdf.save())).getPageCount(),1);
});

test('account closure skips shared, cross-school and forged photo references', async () => {
    const calls = [];
    process.env.NEXT_PUBLIC_SUPABASE_URL='https://example.supabase.co';
    const {closeAccount} = load('src/lib/account-closing.ts',{
        './account-deletion':{deletionKindForRole:()=> 'learner'},'./invite-codes':{revokeInviteCodes:()=>{}},
    });
    const run = (url, shared) => closeAccount({
        storage:{from:()=>({remove:keys=>{calls.push(keys);return {};}})},
        from:table=>({select(){return this;},eq(){return this;},neq(){return this;},update(){return this;},
            maybeSingle:()=>({data:{avatar_url:url,school_id:'school'}}),count:table==='schools'?shared:0}),
    },'me','STUDENT');
    const prefix = process.env.NEXT_PUBLIC_SUPABASE_URL + '/storage/v1/object/public/photos/';
    await run(prefix+'school/a.jpeg',1);
    await run(prefix+'other/a.jpeg',0);
    await run(prefix+'school/attachments/a.jpeg',0);
    await run(prefix.replace('example','forged')+'school/a.jpeg',0);
    assert.equal(calls.length,0);
    await run(prefix+'school/a.jpeg',0);
    assert.deepEqual(calls,[['school/a.jpeg']]);
});
