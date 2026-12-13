import { preparationContext, preparationCoverage } from '../src/domain/preparation-pathways.js';
import { stateBlock } from './learner-states.js';
const e = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function preparationAccountMarkup({profile=null,loading=false,error=null,saving=false}={}) {
  const goal = profile?.pathwayIds.length === 2 ? 'both' : profile?.pathwayIds[0] || 'both';
  const disabled = loading || saving || Boolean(error);
  return '<section class="panel" id="preparation-profile"><h2>One foundation, your exam goals.</h2><p>NEET-PG and INI-CET use the same topics and one revision history. Their requirements and exam runs stay separate.</p>'+
    (loading ? '<p role="status">Loading your saved goals…</p>' : error ? stateBlock({ compact: true, title: 'We couldn’t load your saved goals.', detail: 'You can retry, or try again when your connection is stable.', retry: { action: 'retry-preparation', label: 'Retry goals' } }) : '<p role="status">'+(profile ? 'Saved goals: '+e(profile.pathwayIds.map(id=>id==='neet-pg'?'NEET-PG':'INI-CET').join(' + '))+'.' : 'Choose your goals. No goal has been assigned to this account yet.')+'</p>')+
    '<form id="preparation-profile-form"><div class="two-column"><label>Preparation goal<select name="preparationGoal" '+(disabled?'disabled':'')+'>'+[['both','Both · NEET-PG + INI-CET'],['neet-pg','NEET-PG'],['ini-cet','INI-CET']].map(([id,label])=>'<option value="'+id+'"'+(goal===id?' selected':'')+'>'+label+'</option>').join('')+'</select></label><label>Primary goal when preparing for both<select name="primaryGoal" '+(disabled?'disabled':'')+'><option value="neet-pg"'+(profile?.primaryPathwayId!=='ini-cet'?' selected':'')+'>NEET-PG</option><option value="ini-cet"'+(profile?.primaryPathwayId==='ini-cet'?' selected':'')+'>INI-CET</option></select></label></div><button type="submit" '+(disabled?'disabled':'')+'>'+(saving?'Saving goals…':'Save goals')+'</button></form><p>Your goals are saved to your account and available on your other devices. Changing goals keeps notes, attempts, revision history and unfinished sessions.</p><p class="muted">Content relevance needs reviewed objective mappings. Selecting a goal does not certify coverage or activate a simulator.</p><a href="/web/library.html?scope=goals">Open Library for my goals →</a></section>';
}
export function preparationScopeMarkup(library, scope) {
  const setup = '<a href="/web/account.html#preparation-profile">Change preparation goals</a>';
  if (!library.preparation) return '<section class="preparation-focus" aria-label="Preparation focus"><p>Showing all topics. Set your exam goals to focus this list. '+setup+'</p></section>';
  const context = preparationContext(library.preparation.curriculum, library.preparation.profile);
  if (library.preparation.status === 'invalid-profile') context.status='invalid-profile';
  if (context.status !== 'configured') return '<section class="preparation-focus" aria-label="Preparation focus"><p>'+(context.status==='invalid-profile'?'Your saved preparation goals need updating.':'Choose NEET-PG, INI-CET or both to focus this workspace.')+' '+setup+' · <a href="/web/library.html?scope=all">Explore all knowledge</a></p></section>';
  const selected = ['all','goals','foundations'].includes(scope) ? scope : 'goals';
  const report = preparationCoverage(library,context.curriculum,context.profile);
  const unmapped=!report.pathways.some(p=>p.required);
  const notice=unmapped&&selected==='goals'
    ? '<p role="status">No approved exam-goal requirements are mapped yet. Showing published questions and notes for general practice only; their suitability for your selected exam has not been reviewed.</p>'
    : unmapped&&selected==='foundations'
      ? '<p role="status">No approved goal requirements are mapped yet, so required foundations cannot be identified. Choose Explore all knowledge to browse published material.</p>'
      : '';
  return '<section class="preparation-focus" aria-label="Preparation focus"><div class="workspace-chips"><strong>'+e(report.pathways.map(p=>p.label).join(' + '))+'</strong><label>Content scope<select data-workspace-option="scope" aria-label="Content scope">'+[['goals','For my goals'],['foundations','Needed foundations'],['all','Explore all knowledge']].map(([id,label])=>'<option value="'+id+'"'+(selected===id?' selected':'')+'>'+label+'</option>').join('')+'</select></label>'+setup+'</div>'+notice+'<details><summary>Coverage for each exam · content inventory</summary><p>Counts cover mapped objectives, not the complete official syllabus, mastery or predicted exam results. Unmapped knowledge remains available in Explore all knowledge.</p><ul>'+report.pathways.map(p=>'<li><strong>'+e(p.label)+'</strong>: '+(p.status==='unmapped'?'Not mapped yet — no reviewed requirements are configured.':p.required+' mapped objectives · '+p.withTeaching+' with teaching · '+p.withAssessment+' with assessment · '+p.assessmentFamilies+' assessment families. Missing teaching: '+p.missingTeaching.length+'; missing assessment: '+p.missingAssessment.length+'.')+'</li>').join('')+'</ul></details></section>';
}
