// Standalone offline rehearsal, no remote D1 binding.
import {createD1} from '../../../tests/helpers/d1-sqlite.js';
import {readFileSync,readdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const db=createD1().raw;
for(const f of readdirSync('cloudflare/d1-content').filter(x=>/^002[5-8].*sql$/.test(x)).sort())db.exec(readFileSync('cloudflare/d1-content/'+f,'utf8'));
const objects=()=>db.prepare("SELECT name FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY name").all().map(x=>x.name);
const before=objects();
function install(){
 for(const f of ['../v3-4/private-owner-decisions.sql','access.sql'])db.exec(readFileSync(new URL(f,import.meta.url),'utf8'));
 for(const table of ['private_owner_decisions','private_review_access','effective_original_events','effective_held_withdrawals']){
  assert.equal(db.prepare('SELECT count(*) n FROM '+table).get().n,0);
 }
 assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
 assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
}
db.exec('BEGIN');
install();
const added=objects().filter(x=>!before.includes(x));
db.exec('ROLLBACK');
assert.deepEqual(objects(),before);
install();
assert.deepEqual(objects().filter(x=>!before.includes(x)),added);
console.log('Local install, empty-ledger, foreign key, integrity, transaction rollback and reinstall passed.',added);
db.close();
