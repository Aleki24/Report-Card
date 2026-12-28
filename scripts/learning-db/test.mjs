// Only in-memory PGlite, never a configured DB. Run with @electric-sql/pglite installed in a scratch directory.
import { PGlite } from '@electric-sql/pglite';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const db = new PGlite();
const script = name => db.exec(readFileSync('scripts/learning-db/'+name+'.sql','utf8'));
await db.exec(`
create role anon; create role authenticated; create role service_role;
create table users(id text primary key, school_id uuid, role text, is_active boolean);
create table students(id text primary key, school_id uuid, status text);
create table school_invoices(school_id uuid, period_start date, period_end date, paid_at timestamptz,
 paid_amount integer, confirmed_by text, status text);
insert into users values ('one',null,'PENDING',true),('two',gen_random_uuid(),'STUDENT',true);
insert into students select id,school_id,'ACTIVE' from users where id='two';
insert into school_invoices select school_id,current_date-1,current_date+1,now(),1,'owner','PAID' from students;
`);
await script('apply'); await script('apply'); await script('verify');
async function check(id,allowed,change=''){
 await db.exec('begin;'+change);
 const {rows:[{ok}]}=await db.query('select public.learning_pdf_until($1)>now() as ok',[id]);
 await db.exec('rollback');
 assert.equal(ok===true,allowed,id+' '+change);
}
await check('missing',false);
await check('one',false);
await check('two',true);
for(const sql of [
 "update students set school_id=gen_random_uuid()", "update users set is_active=false",
 "update users set role='ADMIN'", "update school_invoices set school_id=gen_random_uuid()",
 "update school_invoices set paid_amount=0", "update school_invoices set confirmed_by=null",
 "update school_invoices set paid_at=now()+interval '1 hour'",
 "update school_invoices set period_end=current_date-1", "update school_invoices set period_start=current_date+2",
 ...['DEACTIVATED','GRADUATED','TRANSFERRED','PENDING'].map(x=>"update students set status='"+x+"'"),
 ...['VOID','DUE','FREE'].map(x=>"update school_invoices set status='"+x+"'")
])await check('two',false,sql);
await db.exec("insert into learning_private.grants(event_id,account,starts_at,ends_at) values ('a','one',now(),now()+interval '1 day')");
await check('one',true);
await check('one',false,"update users set is_active=false");
await check('one',false,"update learning_private.grants set starts_at=now()+interval '1 hour'");
await check('one',false,"update learning_private.grants set starts_at=now()-interval '1 day',ends_at=now()");
await check('one',false,"insert into learning_private.revocations(event_id,reversal_id) values ('a','b')");
await script('rollback'); await script('rollback'); await script('apply'); await script('verify');
await check('one',true);
await db.close();
console.log('PASS personal, paid school, tenant, active dates, revocation, privileges and repeated apply/rollback');
