"""ACCEPTED in production 2026-11-25T23:3xZ on the owner's go-ahead (2026-11-26 05:00 IST "Ok do", replying to the request to accept the 47 prepared splits; an earlier attempt at 04:50 was blocked by the permission check), replying to the subject recheck that listed
Medicine splits as priority 1). Adds specific Medicine concepts beside broad umbrella concepts (Stroke, Cardiac
arrhythmias, Valvular heart disease, Movement disorders, Headache, Arboviral infections, Zoonoses, Respiratory
viral infections, Hypertension), which keep their existing bindings (same pattern as surgery_splits_v1.py).
Wordings are original AI drafts; not clinical approval or learner release."""
EXISTING = {}
SUBJECT = 'medicine'
SUBJECTS = ('medicine',)
SUBJECT_NAME = 'General Medicine'
BATCH_KIND = 'concept batch'
VERSION = 'splits-v1'
BATCH_DATE = '20261126'
PROPOSED_ONLY = False
CONCEPT_TYPES = ('structure', 'function', 'disorder', 'clinical-finding', 'investigation',
                 'clinical-skill', 'intervention', 'field')
EVIDENCED_SUBJECTS_ONLY = True
SCOPE_CODES = ('GM 18.2', 'GM18.8', 'GM 18.11', 'GM 18.14', 'GM18.9', 'GM 1.7', 'GM 1.18', 'GM 19.2', 'GM 19.5',
               'GM 17.1', 'GM17.14', 'GM26.25', 'GM26.18', 'GM26.23', 'GM 8.1', 'GM 8.4', 'GM 8.6')
C = []
def c(label, kind, system, links, aliases=(), expected=(), organs=(), task=None):
    d = {'label': label, 'aliases': list(aliases), 'system': system, 'links': links, 'extraSubjects': list(expected),
         'conceptType': kind, 'umbrella': False, 'organs': list(organs)}
    if task: d['task'] = task
    C.append(d)
S = lambda code, text: (code, text)
D = 'disorder'
CV, NV, IM, RS = 'cardiovascular', 'nervous', 'immune', 'respiratory'
# Stroke
c('Ischaemic stroke', D, NV, [
   S('GM 18.2', 'Describe the mechanisms of ischaemic stroke (large-artery atherosclerosis, cardioembolism, small-vessel disease) and their risk factors.'),
   S('GM18.8', 'Recognise early CT and MRI findings of ischaemic stroke and the role of CT in excluding haemorrhage.'),
   S('GM 18.11', 'Explain the time window, eligibility and contraindications for thrombolysis and thrombectomy in ischaemic stroke.')],
  ['Cerebral infarction', 'Acute ischaemic stroke'], organs=['brain', 'arteries'])
c('Intracerebral haemorrhage', D, NV, [
   S('GM 18.2', 'Describe the causes of intracerebral haemorrhage, chiefly hypertension, and its typical sites.'),
   S('GM 18.14', 'Enumerate the indications for surgery in intracerebral haemorrhage.')],
  ['Primary intracerebral haemorrhage', 'Hypertensive intracerebral haemorrhage'], organs=['brain'])
c('Subarachnoid haemorrhage', D, NV, [
   S('GM 18.2', 'Describe subarachnoid haemorrhage from a ruptured berry aneurysm, its thunderclap headache and complications.'),
   S('GM18.8', 'Explain the use of non-contrast CT, lumbar puncture for xanthochromia and angiography in suspected subarachnoid haemorrhage.')],
  ['SAH', 'Aneurysmal subarachnoid haemorrhage'], organs=['brain', 'meninges', 'arteries'])
c('Transient ischaemic attack', D, NV, [
   S('GM18.9', 'Describe transient ischaemic attack, the early stroke risk after it, and the urgent work-up of its cause.')],
  ['TIA', 'Mini-stroke'], organs=['brain', 'arteries'])
# Heart
c('Atrial fibrillation', D, CV, [
   S('GM 1.7', 'Describe the causes, ECG features, stroke risk scoring, rate and rhythm control and anticoagulation in atrial fibrillation.')],
  [], organs=['heart'])
c('Mitral stenosis', D, CV, [
   S('GM 1.18', 'Describe the rheumatic cause, signs (loud S1, opening snap, mid-diastolic murmur), complications and grading of mitral stenosis and when to intervene.')],
  ['Rheumatic mitral stenosis'], organs=['heart'])
c('Mitral regurgitation', D, CV, [
   S('GM 1.18', 'Describe the causes, pansystolic murmur, haemodynamic effects and indications for surgery in mitral regurgitation.')],
  ['Mitral incompetence'], organs=['heart'])
c('Aortic stenosis', D, CV, [
   S('GM 1.18', 'Describe the causes, symptoms (angina, syncope, breathlessness), ejection systolic murmur and indications for valve replacement in aortic stenosis.')],
  ['Calcific aortic stenosis'], organs=['heart'])
c('Aortic regurgitation', D, CV, [
   S('GM 1.18', 'Describe the causes, peripheral signs, early diastolic murmur and indications for surgery in aortic regurgitation.')],
  ['Aortic incompetence'], organs=['heart'])
# Neurology
c('Parkinson disease', D, NV, [
   S('GM 19.2', 'Describe the motor features of Parkinson disease: rest tremor, rigidity, bradykinesia and postural instability.'),
   S('GM 19.5', 'Distinguish Parkinson disease from drug-induced and atypical parkinsonism and essential tremor.')],
  ['Idiopathic Parkinson disease', 'Paralysis agitans'], organs=['brain'])
c('Essential tremor', D, NV, [
   S('GM 19.2', 'Describe essential tremor: bilateral action tremor, family history, relief with alcohol and treatment.')],
  ['Benign essential tremor'], organs=['brain'])
c('Tension-type headache', D, NV, [
   S('GM 17.1', 'Describe the features of tension-type headache and how they differ from migraine.'),
   S('GM17.14', 'Discuss lifestyle measures, simple analgesia and avoiding medication-overuse headache in tension-type headache.')],
  ['Tension headache'], organs=['brain'])
c('Cluster headache', D, NV, [
   S('GM 17.1', 'Describe cluster headache: unilateral orbital pain with autonomic features in bouts, and its acute treatment with oxygen and triptans.')],
  [], organs=['brain'])
# Infections
c('Dengue', D, IM, [
   S('GM26.25', 'Describe the phases of dengue, warning signs, severe dengue, platelet and haematocrit monitoring and fluid management.')],
  ['Dengue fever', 'Severe dengue', 'Dengue haemorrhagic fever'], organs=['blood'])
c('Leptospirosis', D, IM, [
   S('GM26.18', 'Describe the exposure, phases, Weil disease and treatment of leptospirosis.')],
  ['Weil disease'], organs=['liver', 'kidney'])
c('Brucellosis', D, IM, [
   S('GM26.18', 'Describe brucellosis: animal and dairy exposure, undulant fever, osteoarticular involvement and treatment.')],
  ['Undulant fever', 'Malta fever'], organs=['bone', 'joint'])
c('Plague', D, IM, [
   S('GM26.18', 'Describe bubonic and pneumonic plague, rodent and flea transmission, diagnosis and treatment.')],
  ['Bubonic plague', 'Pneumonic plague'], organs=['lymph-nodes', 'lung'])
c('Anthrax', D, IM, [
   S('GM26.18', 'Describe cutaneous, inhalational and gastrointestinal anthrax and their treatment.')],
  ['Malignant pustule'], organs=['skin', 'lung'])
c('Influenza', D, RS, [
   S('GM26.23', 'Describe the pathogenesis, presentation, complications, antiviral treatment and vaccination of influenza.')],
  ['Flu', 'Seasonal influenza'], organs=['lung'])
# Hypertension
c('Secondary hypertension', D, CV, [
   S('GM 8.1', 'Describe the renal, endocrine, vascular and drug causes of secondary hypertension.'),
   S('GM 8.4', 'Identify clues to secondary hypertension: young onset, resistant hypertension, hypokalaemia, abdominal bruit.'),
   S('GM 8.6', 'Match representative findings to renovascular disease, primary aldosteronism, phaeochromocytoma and Cushing syndrome.')],
  [], organs=['kidney', 'adrenal'])
