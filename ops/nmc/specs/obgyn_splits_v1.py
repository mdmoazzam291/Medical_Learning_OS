"""ACCEPTED in production 2026-11-25T23:3xZ on the owner's go-ahead (2026-11-26 05:00 IST "Ok do", replying to the request to accept the 47 prepared splits; an earlier attempt at 04:50 was blocked by the permission check), replying to the subject recheck). Adds specific OBG concepts beside the umbrellas Antepartum haemorrhage, Hypertensive disorders of pregnancy, Postpartum haemorrhage, Cervical cancer, Abnormal labour and Puerperium. AI drafts; not clinical approval or learner release."""
EXISTING = {}
SUBJECT = 'obstetrics-gynaecology'
SUBJECTS = ('obstetrics-gynaecology',)
SUBJECT_NAME = 'Obstetrics & Gynaecology'
BATCH_KIND = 'concept batch'
VERSION = 'splits-v1'
BATCH_DATE = '20261126'
PROPOSED_ONLY = False
CONCEPT_TYPES = ('structure', 'function', 'disorder', 'clinical-finding', 'investigation',
                 'clinical-skill', 'intervention', 'field')
EVIDENCED_SUBJECTS_ONLY = True
SCOPE_CODES = ('OG10.1', 'OG12.1', 'OG16.1', 'OG33.1', 'OG14.1', 'OG19.1')
C = []
def c(label, kind, system, links, aliases=(), expected=(), organs=(), task=None):
    d = {'label': label, 'aliases': list(aliases), 'system': system, 'links': links, 'extraSubjects': list(expected),
         'conceptType': kind, 'umbrella': False, 'organs': list(organs)}
    if task: d['task'] = task
    C.append(d)
S = lambda code, text: (code, text)
D = 'disorder'
RP, CV = 'reproductive', 'cardiovascular'
c('Placenta praevia', D, RP, [
   S('OG10.1', 'Describe placenta praevia: painless bright red bleeding, malpresentation, ultrasound diagnosis, no digital examination, and timing of delivery.')],
  ['Low-lying placenta'], organs=['placenta', 'uterus'])
c('Abruptio placentae', D, RP, [
   S('OG10.1', 'Describe placental abruption: painful bleeding, tense tender uterus, fetal distress, DIC risk and urgent delivery.')],
  ['Placental abruption', 'Accidental haemorrhage'], organs=['placenta', 'uterus'])
c('Pre-eclampsia', D, CV, [
   S('OG12.1', 'Describe the diagnostic criteria, severe features, mechanism, monitoring and timing of delivery in pre-eclampsia.')],
  ['Preeclampsia', 'Pre-eclamptic toxaemia'], organs=['placenta', 'kidney'])
c('Eclampsia', D, CV, [
   S('OG12.1', 'Describe eclampsia, its immediate management with magnesium sulphate, blood pressure control and delivery.')],
  ['Eclamptic seizures'], organs=['brain', 'placenta'])
c('HELLP syndrome', D, CV, [
   S('OG12.1', 'Describe haemolysis, elevated liver enzymes and low platelets as a severe form of pre-eclampsia and its management.')],
  ['Haemolysis, elevated liver enzymes and low platelets'], organs=['liver', 'blood'])
c('Atonic postpartum haemorrhage', D, RP, [
   S('OG16.1', 'Describe uterine atony as the commonest cause of postpartum haemorrhage, its risk factors, uterotonic sequence and escalation.')],
  ['Uterine atony'], organs=['uterus'])
c('Cervical intraepithelial neoplasia', D, RP, [
   S('OG33.1', 'Describe HPV-related cervical intraepithelial neoplasia, its grades, colposcopy and treatment by ablation or excision.')],
  ['CIN', 'Cervical dysplasia'], organs=['cervix'])
c('Obstructed labour', D, RP, [
   S('OG14.1', 'Describe the causes, signs (Bandl ring, moulding, maternal exhaustion), complications and prevention of obstructed labour.')],
  ['Neglected labour'], organs=['uterus', 'pelvis'])
c('Puerperal sepsis', D, RP, [
   S('OG19.1', 'Describe puerperal sepsis: risk factors, features, organisms, maternal sepsis bundle and prevention.')],
  ['Puerperal infection'], organs=['uterus'])
