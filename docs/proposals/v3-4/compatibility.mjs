import { createD1 } from '../../../tests/helpers/d1-sqlite.js';
import {readFileSync,readdirSync} from 'node:fs';
const db=createD1().raw;
for(const f of readdirSync('cloudflare/d1-content').filter(x=>/^002[5-8].*sql$/.test(x)).sort())db.exec(readFileSync('cloudflare/d1-content/'+f,'utf8'));
db.exec(readFileSync(new URL('private-owner-decisions.sql',import.meta.url),'utf8'));
db.prepare(readFileSync(new URL('append.sql',import.meta.url),'utf8'));
console.log(db.prepare('PRAGMA integrity_check').get(),db.prepare('PRAGMA foreign_key_check').all());
db.close();
