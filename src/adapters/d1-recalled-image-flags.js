// ADR-206: "image needs replacing" flags on recalled-question images. Append-only events; latest action wins.
const LATEST = `(SELECT action FROM content_recalled_image_flag_events e WHERE e.asset_path = %s ORDER BY e.id DESC LIMIT 1)`;
// The column must be table-qualified: inside the subquery a bare asset_path would mean the event's own column.
export const flaggedExpr = (col) => { if (!/^[a-z_]+\.asset_path$/.test(col)) throw new Error('flaggedExpr needs a qualified column'); return LATEST.replace('%s', col); };
const PATH = /^assets\/IMG-[A-Za-z0-9._-]{1,52}$/;

export class RecalledImageFlagError extends Error { constructor(code) { super(code); this.code = code; } }

export async function imageFlagged(db, assetPath) {
  const r = await db.prepare('SELECT action FROM content_recalled_image_flag_events WHERE asset_path = ? ORDER BY id DESC LIMIT 1').bind(assetPath).first();
  return r?.action === 'flagged';
}

// Images a question version shows, with their flag state (for the Admin answer screen).
export async function questionImagesWithFlags(db, questionVersionId) {
  // sharedWith (ADR-208): other questions whose current (non-retired) version shows the same file; replacing the
  // file changes it there too.
  const rows = (await db.prepare(`SELECT c.role, c.position, c.asset_path p, ${flaggedExpr('c.asset_path')} a,
      (SELECT count(DISTINCT q2.question_id) FROM catalog_question_recalled_images c2 JOIN catalog_questions q2 ON q2.question_version_id = c2.question_version_id
        WHERE c2.asset_path = c.asset_path AND q2.status <> 'retired' AND q2.question_id <> (SELECT question_id FROM catalog_questions WHERE question_version_id = c.question_version_id)) shared
    FROM catalog_question_recalled_images c WHERE c.question_version_id = ? ORDER BY c.role DESC, c.position`).bind(questionVersionId).all()).results ?? [];
  return rows.map((r) => ({ role: r.role, position: r.position, assetPath: r.p, needsReplacing: r.a === 'flagged', sharedWith: Number(r.shared) || 0 }));
}

export async function setImageFlag(db, { assetPath, flagged, note = null, actor, now }) {
  if (typeof assetPath !== 'string' || !PATH.test(assetPath) || typeof flagged !== 'boolean'
    || (note !== null && (typeof note !== 'string' || !note.trim() || note.length > 300))) throw new RecalledImageFlagError('recalled_image_flag_invalid');
  const img = await db.prepare('SELECT 1 FROM content_recalled_question_images WHERE asset_path = ?').bind(assetPath).first();
  if (!img) throw new RecalledImageFlagError('recalled_image_flag_not_found');
  if ((await imageFlagged(db, assetPath)) === flagged) return { status: 'recalled_image_flag_unchanged', assetPath, needsReplacing: flagged };
  await db.prepare('INSERT INTO content_recalled_image_flag_events (asset_path, action, note, actor_id, recorded_at) VALUES (?,?,?,?,?)')
    .bind(assetPath, flagged ? 'flagged' : 'cleared', note ? note.trim() : null, actor, now.toISOString()).run();
  return { status: 'recalled_image_flag_saved', assetPath, needsReplacing: flagged };
}

export async function flaggedImagePaths(db) {
  const rows = (await db.prepare(`SELECT i.asset_path p FROM content_recalled_question_images i WHERE ${flaggedExpr('i.asset_path')} = 'flagged' ORDER BY i.asset_path`).all()).results ?? [];
  return rows.map((r) => r.p);
}
