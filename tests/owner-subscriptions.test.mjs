import test from 'node:test';
import assert from 'node:assert/strict';
import { accountsCsv, billingState, filterSchools, openingTerm, ownerTotals } from '../src/lib/school-billing.ts';

const jan = {start_date: '2027-01-04', end_date: '2027-04-02', is_current: true};
const may = {start_date: '2027-05-03', end_date: '2027-08-06', is_current: false};

test('term dates win over stale flags without charging during breaks', () => {
    const terms = [jan, may];
    assert.equal(openingTerm(terms, '2026-12-30'), null);
    assert.equal(openingTerm(terms, jan.start_date), jan);
    assert.equal(openingTerm(terms, jan.end_date), jan);
    assert.equal(openingTerm(terms, '2027-04-15'), null);
    assert.equal(openingTerm(terms, may.start_date), may);
});

const first = {status:'DUE', amount:3500, dueDate:jan.start_date, periodStart:jan.start_date};
const second = {...first, dueDate:may.start_date, periodStart:may.start_date};

test('grace expires after 14 days and each outstanding term is independent', () => {
    assert.equal(billingState([first], '2027-01-04').kind, 'due');
    assert.equal(billingState([first], '2027-01-17').kind, 'overdue');
    assert.equal(billingState([first], '2027-01-18').kind, 'locked');
    assert.equal(billingState([second,first], may.start_date).invoice, first);
    assert.equal(billingState([second,{...first,status:'PAID'}], may.start_date).invoice, second);
});

test('owner report counts both balances, excludes voids and protects CSV cells', () => {
    const school = {schoolName:'=Demo, "A"', accounts:[{role:'CLASS_TEACHER',active:2,total:3}],
        invoices:[first, second, {...first,status:'PAID',paidAmount:3000},{...first,status:'VOID'}], state:{kind:'locked'}};
    const schools = [school,{schoolName:'Empty',accounts:[],invoices:[],state:{kind:'none'}}];
    assert.deepEqual(ownerTotals(schools), {owed:7000,collected:3000,unpaid:1,users:3,active:2});
    assert.deepEqual(filterSchools(schools,'demo','unpaid'), [school]);
    assert.deepEqual(filterSchools(schools,'demo','paid'), []);
    const csv = accountsCsv(schools);
    assert.ok(csv.includes(`"'=Demo, ""A""","Class teacher","3","2","1"`));
    assert.ok(csv.includes('"Empty","No accounts","0","0","0"'));
});
