"""ACCEPTED in production 2026-11-25T23:3xZ on the owner's go-ahead (2026-11-26 05:00 IST "Ok do", replying to the request to accept the 47 prepared splits; an earlier attempt at 04:50 was blocked by the permission check), replying to the subject recheck). Adds the main national infectious disease programmes as concepts beside the umbrella National programmes for infectious diseases (CM8.3). Programme names and components change; all items marked check against current guidance. AI drafts; not learner release."""
EXISTING = {}
SUBJECT = 'community-medicine'
SUBJECTS = ('community-medicine',)
SUBJECT_NAME = 'Community Medicine'
BATCH_KIND = 'concept batch'
VERSION = 'splits-v1'
BATCH_DATE = '20261126'
PROPOSED_ONLY = False
CONCEPT_TYPES = ('structure', 'function', 'disorder', 'clinical-finding', 'investigation',
                 'clinical-skill', 'intervention', 'field')
EVIDENCED_SUBJECTS_ONLY = True
SCOPE_CODES = ('CM8.3',)
C = []
def c(label, kind, system, links, aliases=(), expected=(), organs=(), task=None):
    d = {'label': label, 'aliases': list(aliases), 'system': system, 'links': links, 'extraSubjects': list(expected),
         'conceptType': kind, 'umbrella': False, 'organs': list(organs)}
    if task: d['task'] = task
    C.append(d)
S = lambda code, text: (code, text)
D = 'disorder'
PHS = 'general'
c('National Tuberculosis Elimination Programme', 'field', PHS, [
   S('CM8.3', 'Describe the goals, case finding, diagnosis, treatment, Ni-kshay notification and patient support of the national TB elimination programme.')],
  ['NTEP', 'Revised National Tuberculosis Control Programme', 'RNTCP'], organs=['lung'])
c('National Vector Borne Disease Control Programme', 'field', PHS, [
   S('CM8.3', 'Describe the diseases covered, vector control, case detection and treatment strategies of the national vector-borne disease programme.')],
  ['NVBDCP', 'NCVBDC'], organs=[])
c('National AIDS Control Programme', 'field', PHS, [
   S('CM8.3', 'Describe prevention, testing, treatment, prevention of parent-to-child transmission and targeted interventions under the national AIDS and STD control programme.')],
  ['NACP', 'National AIDS and STD Control Programme'], organs=[])
c('National Leprosy Eradication Programme', 'field', PHS, [
   S('CM8.3', 'Describe case detection, multidrug therapy, disability prevention and chemoprophylaxis of contacts under the national leprosy programme.')],
  ['NLEP'], organs=['skin', 'peripheral-nerves'])
