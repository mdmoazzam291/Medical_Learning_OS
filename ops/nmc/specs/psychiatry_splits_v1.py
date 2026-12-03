"""ACCEPTED in production 2026-11-25T23:3xZ on the owner's go-ahead (2026-11-26 05:00 IST "Ok do", replying to the request to accept the 47 prepared splits; an earlier attempt at 04:50 was blocked by the permission check), replying to the subject recheck). Adds specific anxiety-spectrum disorders beside the umbrella Anxiety disorders (NMC PS 7 includes OCD). AI drafts; not clinical approval or learner release."""
EXISTING = {}
SUBJECT = 'psychiatry'
SUBJECTS = ('psychiatry',)
SUBJECT_NAME = 'Psychiatry'
BATCH_KIND = 'concept batch'
VERSION = 'splits-v1'
BATCH_DATE = '20261126'
PROPOSED_ONLY = False
CONCEPT_TYPES = ('structure', 'function', 'disorder', 'clinical-finding', 'investigation',
                 'clinical-skill', 'intervention', 'field')
EVIDENCED_SUBJECTS_ONLY = True
SCOPE_CODES = ('PS 7.1',)
C = []
def c(label, kind, system, links, aliases=(), expected=(), organs=(), task=None):
    d = {'label': label, 'aliases': list(aliases), 'system': system, 'links': links, 'extraSubjects': list(expected),
         'conceptType': kind, 'umbrella': False, 'organs': list(organs)}
    if task: d['task'] = task
    C.append(d)
S = lambda code, text: (code, text)
D = 'disorder'
NV = 'nervous'
c('Obsessive-compulsive disorder', D, NV, [
   S('PS 7.1', 'Describe obsessions and compulsions, insight, and treatment with SSRIs and exposure and response prevention in obsessive-compulsive disorder.')],
  ['OCD'], organs=['brain'])
c('Panic disorder', D, NV, [
   S('PS 7.1', 'Describe recurrent unexpected panic attacks, anticipatory anxiety, medical mimics and treatment of panic disorder.')],
  [], organs=['brain'])
c('Generalised anxiety disorder', D, NV, [
   S('PS 7.1', 'Describe persistent excessive worry with physical tension in generalised anxiety disorder and its management.')],
  ['GAD', 'Generalized anxiety disorder'], organs=['brain'])
c('Phobic anxiety disorders', D, NV, [
   S('PS 7.1', 'Describe specific phobia, social anxiety disorder and agoraphobia and their treatment with exposure-based therapy.')],
  ['Phobias'], organs=['brain'])
