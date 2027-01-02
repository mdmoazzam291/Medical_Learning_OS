"""Synthetic SQLite contract tests. Only temporary local databases."""
from pathlib import Path
from tempfile import TemporaryDirectory
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from hashlib import sha256
import json,sqlite3
root=Path(__file__).parent
ddl=(root/'private-owner-decisions.sql').read_text()
sql=(root/'append.sql').read_text()
def hash_of(s):return sha256(s.encode()).hexdigest()
def put(db,q,authorized=True):
 if not authorized:raise PermissionError()
 q=dict(q,fp=hash_of(json.dumps(q,sort_keys=True)))
 old=db.execute('SELECT id,recorded_at,actor,fingerprint FROM private_owner_decisions WHERE operation_id=:op',q).fetchone()
 if old:
  if old[2:]!=(q['actor'],q['fp']):raise ValueError('collision')
  return old[:2]
 try:result=db.execute(sql,q).fetchone()
 except sqlite3.IntegrityError:
  old=db.execute('SELECT id,recorded_at FROM private_owner_decisions WHERE operation_id=:op AND actor=:actor AND fingerprint=:fp',q).fetchone()
  if old:return old
  raise
 if result is None:raise ValueError('stale')
 return result
def rejects(fn):
 try:fn()
 except (PermissionError,ValueError,sqlite3.IntegrityError):return
 raise AssertionError('accepted')
def check(lane,path):
 db=sqlite3.connect(path,isolation_level=None)
 db.executescript('''
 CREATE TABLE content_recalled_question_drafts(question_id,document,practice_eligible);
 CREATE TABLE content_library_imports(import_id,status,digest,manifest);
 CREATE TABLE catalog_questions(question_id);
 CREATE TABLE content_private_question_revisions(lane,question_id,source_ref,source_digest,version,digest);
 '''+ddl)
 raw='{"id":"demo"}' if lane=='held' else '{"questions":[{"questionId":"demo","origins":[]}]}'
 q=dict(lane=lane,qid='demo',src='demo' if lane=='held' else 'batch',raw=raw,base=hash_of(raw),
        digest=hash_of(raw if lane=='held' else 'snapshot'),rev=1,actor='mock',op='1',prev=0,event='inspect',category='',reason='')
 if lane=='held':db.execute('INSERT INTO content_recalled_question_drafts VALUES(:qid,:raw,0)',q)
 else:db.execute("INSERT INTO content_library_imports VALUES(:src,'draft',:base,:raw)",q)
 for invalid in [dict(lane='preview'),dict(src='wrong'),dict(raw='changed'),dict(event='publish'),dict(event='correct'),dict(event='withdraw')]:
  rejects(lambda:put(db,q|invalid))
 first=put(db,q)
 assert put(db,q)==first
 rejects(lambda:put(db,q,False))
 rejects(lambda:put(db,q|dict(actor='another')))
 rejects(lambda:put(db,q|dict(op='stale')))
 barrier=Barrier(2)
 def race(op):
  con=sqlite3.connect(path,isolation_level=None)
  barrier.wait()
  try:return put(con,q|dict(op=op,prev=1,event='correct',category='key',reason='mock'))
  except sqlite3.IntegrityError:return None
  finally:con.close()
 with ThreadPoolExecutor(2) as pool:assert sum(bool(x) for x in pool.map(race,['A','B']))==1
 w=q|dict(event='withdraw',reason='mock',prev=2,op='w')
 assert put(db,w)[0]==3
 rejects(lambda:put(db,w|dict(prev=3,op='double')))
 for stmt in ["UPDATE private_owner_decisions SET actor='x'",'DELETE FROM private_owner_decisions','INSERT OR REPLACE INTO private_owner_decisions SELECT * FROM private_owner_decisions']:
  rejects(lambda:db.execute(stmt))
 db.execute("INSERT INTO content_private_question_revisions VALUES(:lane,:qid,:src,:base,2,:d)",q|dict(d=hash_of('v2')))
 rejects(lambda:put(db,q|dict(op='old',prev=3)))
 new=q|dict(rev=2,digest=hash_of('v2'),op='new')
 assert put(db,new)[0]==4
 assert put(db,q)==first
 db.execute("INSERT INTO catalog_questions VALUES('demo')")
 rejects(lambda:put(db,new|dict(op='blocked',prev=4)))
 assert db.execute('SELECT count(*) FROM private_owner_decisions').fetchone()==(4,)
 assert db.execute('PRAGMA integrity_check').fetchone()==('ok',)
 db.close()
 print(lane,'PASS: retry, actor, race, correction, withdrawal, supersession, immutability and catalogue conflict')
with TemporaryDirectory() as temp:
 for lane in ['held','original']:check(lane,Path(temp)/lane)
