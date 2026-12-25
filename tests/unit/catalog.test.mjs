import test from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { readPage } from '../../src/lib/catalog.ts';

const id = n => '00000000-0000-0000-0000-' + String(n).padStart(12,'0');
const owner = id(1000);
const db = createClient('https://fixture.invalid','fake',{global:{fetch: async url => {
  const q = new URL(url).searchParams;
  const fields = q.get('select');
  const isStock = fields.includes('barcode');
  assert.equal(q.get('order'),'id.asc');
  assert.equal(q.get('owner_id'),'eq.' + owner);
  assert.doesNotMatch(fields,/updated_at/);
  const data=Array.from({length:isStock?201:51},(_,i)=>({id:id(i+1)}));
  return Response.json(data.filter(x=>!q.has('id') || x.id > q.get('id').slice(3)).slice(0,+q.get('limit')));
}}});
for (const [kind,n] of [['inventory',201],['khatabook',51]]) {
  test(kind+' pages are complete, ordered and owner-scoped',async()=>{
    let cursor=null;
    const ids=[];
    do {
      const page=await readPage(db,owner,kind,'',cursor);
      assert.equal(page.ok,true);
      ids.push(...page.rows.map(x=>x.id));
      cursor=page.next;
    } while(cursor && ids.length<300);
    assert.deepEqual(ids,Array.from({length:n},(_,i)=>id(i+1)));
  });
}

function fixture(check, reply=[], status=200) {
  return createClient('https://fixture.invalid','fake',{global:{fetch:async url=>{
    check(new URL(url).searchParams);
    return Response.json(reply,{status});
  }}});
}
test('customer preselection is scoped to the signed-in owner',async()=>{
  const scoped=fixture(q=>{
    assert.equal(q.get('owner_id'),'eq.'+owner);
    assert.equal(q.get('id'),'eq.'+id(51));
  });
  assert.deepEqual(await readPage(scoped,owner,'khatabook',id(51),null,'customer'),{ok:true,rows:[],next:null});
  assert.deepEqual(await readPage(scoped,owner,'khatabook','bad',null,'customer'),{ok:false});
});
test('barcode lookup preserves leading zeroes and duplicate candidates',async()=>{
  const scoped=fixture(q=>assert.equal(q.get('barcode'),'in.(00123)'),[{id:id(1)},{id:id(2)}]);
  const page=await readPage(scoped,owner,'inventory','00123',null,'barcode');
  assert.equal(page.rows.length,2);
});
test('a UPC-A scan also finds the pack saved as EAN-13, and the other way round',async()=>{
  const both=want=>fixture(q=>assert.equal(q.get('barcode'),want));
  await readPage(both('in.(012345678905,0012345678905)'),owner,'inventory','012345678905',null,'barcode');
  await readPage(both('in.(0012345678905,012345678905)'),owner,'inventory','0012345678905',null,'barcode');
});
test('name and code query stays quoted even with commas and quotes',async()=>{
  const term='A,"B';
  const scoped=fixture(q=>assert.equal(q.get('or'),'('+'item_name.ilike.'+JSON.stringify('%'+term+'%')+',barcode.eq.'+JSON.stringify(term)+')'));
  assert.equal((await readPage(scoped,owner,'inventory',term,null)).ok,true);
});
test('a search also looks for the other names of a thing, at the start of a word only',async()=>{
  const scoped=fixture(q=>{
    const looksFor=q.get('or');
    for(const part of ['item_name.ilike."%jaggery%"','item_name.ilike."gur%"','item_name.ilike."% gur%"','item_name.ilike."गुड%"']) assert.ok(looksFor.includes(part),part);
    assert.ok(!looksFor.includes('"%gur%"')); // Yogurt is not jaggery
  });
  assert.equal((await readPage(scoped,owner,'inventory','jaggery',null)).ok,true);
});
test('a failed read is distinguishable from a new shop',async()=>{
  const fail=fixture(()=>{}, {code:'42703',message:'missing column'},400);
  assert.deepEqual(await readPage(fail,owner,'inventory','',null),{ok:false});
  assert.deepEqual(await readPage(fixture(()=>{}),owner,'inventory','',null),{ok:true,rows:[],next:null});
});
