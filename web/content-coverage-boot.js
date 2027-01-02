import {mountFoundationReview} from '/web/nmc-foundation-review.js';
import {mountLearnerPreview} from '/web/nmc-admin-learner-preview.js';
import {mountBatchReview} from '/web/nmc-concept-batch-review.js';
import {mountPrerequisiteDrafts} from '/web/nmc-prerequisite-drafts.js';
import {mountRecalledPilot} from '/web/recalled-question-pilot.js';
import {mountReviewersAdmin} from '/web/reviewers-admin.js';
import {mountQuestionBank,mountQuestionImportHistory,mountReleaseHistory} from '/web/question-bank-admin.js';
import {mountQuickIntake} from '/web/quick-intake.js';
import {mountConceptDraftEditor} from '/web/concept-draft-editor.js';
import {mountSyllabusBaselineEditor} from '/web/syllabus-baseline-editor.js';
import {createSupabaseAuth} from '/src/adapters/supabase-auth.js';
import {createCloudOwner} from '/src/adapters/cloud-owner.js';
import {cloudConfig} from '/web/cloud-config.js';
import {mountCoverage} from '/web/content-coverage.js';
const auth=createSupabaseAuth(cloudConfig),owner=createCloudOwner({...cloudConfig,auth});
const app=document.querySelector('#admin-app');
const mounts=new Map();
function reconcile(selector,mount){
 const root=app?.dataset.ownerState==='loaded'&&globalThis.mlosNavigationAdmin===true?app.querySelector(selector):null;
 const target=root&&!root.closest('[hidden]')?root:null;
 const current=mounts.get(selector);
 if(current?.root===target)return;
 if(current){mounts.delete(selector);current.dispose();}
 if(target)mounts.set(selector,{root:target,dispose:mount(target)});
}
function enhance(){
 reconcile('#owner-question-bank',root=>mountQuestionBank({root,owner,mode:'browse'}));
 reconcile('#owner-question-work-queue',root=>mountQuestionBank({root,owner,mode:'review'}));
 reconcile('#owner-question-release',root=>mountQuestionBank({root,owner,mode:'release'}));
 reconcile('#owner-preview-release',root=>mountRecalledPilot({root,releaseOnly:true,queue:()=>owner.recalledReleaseQueue(),keepKey:(id,note)=>owner.keepRecalledKey(id,note),release:(ids,confirm)=>owner.releaseRecalled(ids,confirm),undo:id=>owner.undoRecalledRelease(id),inspect:id=>owner.recalledReviewer(id)}));
 reconcile('#owner-release-history',root=>mountReleaseHistory({root,owner}));
 reconcile('#owner-question-import-history',root=>mountQuestionImportHistory({root,owner}));
 // Intake keeps its in-flight receipt and file selection if the owner switches subviews.
 const intake=app?.dataset.ownerState==='loaded'&&globalThis.mlosNavigationAdmin===true?app.querySelector('#owner-question-intake'):null;
 if(intake&&!intake.closest('[hidden]')&&!intake.dataset.intakeMounted){
  intake.dataset.intakeMounted='1';mountQuickIntake(intake,{questionOnly:true}).catch(()=>{const status=intake.querySelector('#status');if(status)status.textContent='Admin intake verification failed. Reopen after checking access.';});
 }
 reconcile('#owner-coverage-body',root=>mountCoverage({root,loadPage:filters=>owner.contentCoverage(filters)}));
 reconcile('#owner-concept-editor',root=>mountConceptDraftEditor({root,inspect:input=>owner.conceptDrafts(input),save:input=>owner.saveConceptDraft(input),accept:input=>owner.acceptConceptDraft(input)}));
 reconcile('#owner-syllabus-baselines',root=>mountSyllabusBaselineEditor({root,inspect:input=>owner.syllabusBaselineDrafts(input),save:input=>owner.saveSyllabusBaselineDraft(input),preflight:input=>owner.syllabusReviewPreflight(input)}));
 reconcile('#owner-concept-batch',root=>mountBatchReview({root,load:id=>owner.conceptBatch(id),list:()=>owner.stagedConceptBatches(),accept:input=>owner.acceptConceptBatch(input),identity:async()=>globalThis.mlosNavigationAdmin===true?(await auth.getSession())?.user?.id||null:null}));
 reconcile('#owner-prerequisite-drafts',root=>mountPrerequisiteDrafts({root,load:q=>owner.prerequisiteDrafts(q)}));
 reconcile('#owner-recalled-practice',root=>mountRecalledPilot({root,practiceOnly:true,load:query=>owner.recalledQuestions(query)}));
 reconcile('#owner-recalled-pilot',root=>mountRecalledPilot({root,repairOnly:true,uploadImage:(path,file)=>owner.uploadRecalledImage(path,file),imageStatus:()=>owner.recalledImageStatus(),promote:()=>owner.promoteRecalled()}));
 reconcile('#owner-reviewers',root=>mountReviewersAdmin({root,compact:true,reviewers:()=>owner.recalledReviewers(),setReviewer:input=>owner.setRecalledReviewer(input),assignReview:(days,preview,filter,pick)=>owner.assignRecalledReview(days,preview,filter,pick),changeAssignment:input=>owner.changeRecalledAssignment(input),categories:()=>owner.recalledCategories(),assignmentDesk:q=>owner.assignmentDesk(q),returnUnanswered:b=>owner.returnUnanswered(b),openAssignments:(id,scope)=>owner.openRecalledAssignments(id,scope),reviewHistory:(id,lane,after)=>owner.reviewerSubmissions(id,lane,after),inspectPrivateReceipt:(id,lane,assignmentId)=>owner.reviewerSubmissionReceipt(id,lane,assignmentId),inspectReviewVersion:id=>owner.recalledReviewer(id),inspectReviewImage:(id,role,position)=>owner.recalledReviewerImage(id,role,position),changeAssignments:input=>owner.changeRecalledAssignments(input),cancelInvite:id=>owner.cancelRecalledInvite(id),heldReviewers:()=>owner.heldReviewers(),heldAssignPreview:body=>owner.heldAssignPreview(body),heldAssignAllChunk:body=>owner.heldAssignAllChunk(body)}));
 reconcile('#owner-learner-preview',root=>mountLearnerPreview({root,load:filters=>owner.adminLearnerPreview(filters),identity:async()=>globalThis.mlosNavigationAdmin===true?(await auth.getSession())?.user?.id||null:null}));
 reconcile('#owner-foundation-objectives',root=>mountFoundationReview({root,load:filters=>owner.foundationObjectiveDrafts(filters),editObjective:input=>owner.editObjectiveWording(input),editIdentity:input=>owner.editConceptIdentity(input),identity:async()=>globalThis.mlosNavigationAdmin===true?(await auth.getSession())?.user?.id||null:null}));
}
new MutationObserver(enhance).observe(app,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden','data-owner-state']});
window.addEventListener('mlos:admin-ready',enhance);window.addEventListener('mlos:access',enhance);window.addEventListener('hashchange',enhance);enhance();
