"""ACCEPTED in production 2026-11-25T23:3xZ on the owner's go-ahead (2026-11-26 05:00 IST "Ok do", replying to the request to accept the 47 prepared splits; an earlier attempt at 04:50 was blocked by the permission check), replying to the subject recheck). Adds organism-level Microbiology concepts beside the system-based umbrellas (skin and soft tissue, meningitis, STIs, opportunistic infections, viral hepatitis, URTI, oncogenic infections). AI drafts; not clinical approval or learner release."""
EXISTING = {}
SUBJECT = 'microbiology'
SUBJECTS = ('microbiology',)
SUBJECT_NAME = 'Microbiology'
BATCH_KIND = 'concept batch'
VERSION = 'splits-v1'
BATCH_DATE = '20261126'
PROPOSED_ONLY = False
CONCEPT_TYPES = ('structure', 'function', 'disorder', 'clinical-finding', 'investigation',
                 'clinical-skill', 'intervention', 'field')
EVIDENCED_SUBJECTS_ONLY = True
SCOPE_CODES = ('MI 5.3', 'MI 3.4', 'MI 7.1', 'MI 8.2', 'MI 6.1', 'MI 9.2', 'MI 9.4', 'MI 4.7', 'MI 4.8')
C = []
def c(label, kind, system, links, aliases=(), expected=(), organs=(), task=None):
    d = {'label': label, 'aliases': list(aliases), 'system': system, 'links': links, 'extraSubjects': list(expected),
         'conceptType': kind, 'umbrella': False, 'organs': list(organs)}
    if task: d['task'] = task
    C.append(d)
S = lambda code, text: (code, text)
D = 'disorder'
IM = 'immune'
c('Staphylococcal infections', D, IM, [
   S('MI 5.3', 'Describe Staphylococcus aureus skin and soft tissue infections, toxin-mediated disease and MRSA.'),
   S('MI 3.4', 'Describe Staphylococcus aureus as a cause of acute infective endocarditis and its laboratory identification.')],
  ['Staphylococcus aureus infections', 'Staphylococcal disease'], organs=['skin', 'heart'])
c('Streptococcal infections', D, IM, [
   S('MI 5.3', 'Describe group A streptococcal skin infections (impetigo, erysipelas, cellulitis) and their laboratory diagnosis.'),
   S('MI 7.1', 'Describe streptococcal pharyngitis, its post-streptococcal sequelae and diagnosis.')],
  ['Streptococcus pyogenes infections', 'Group A streptococcal infections'], organs=['skin', 'pharynx'])
c('Gonorrhoea', D, IM, [
   S('MI 8.2', 'Describe Neisseria gonorrhoeae infection, Gram-negative intracellular diplococci on smear, culture and treatment.')],
  ['Gonococcal infection', 'Neisseria gonorrhoeae infection'], organs=['urethra', 'cervix'])
c('Chlamydial infections', D, IM, [
   S('MI 8.2', 'Describe Chlamydia trachomatis genital infection, its complications and nucleic acid amplification testing.')],
  ['Chlamydia trachomatis infection', 'Genital chlamydia'], organs=['urethra', 'cervix'])
c('Meningococcal disease', D, IM, [
   S('MI 6.1', 'Describe Neisseria meningitidis meningitis and septicaemia, purpuric rash, laboratory diagnosis and chemoprophylaxis of contacts.')],
  ['Meningococcal infection', 'Meningococcaemia'], organs=['meninges', 'blood'])
c('Cryptococcosis', D, IM, [
   S('MI 6.1', 'Describe cryptococcal meningitis, India ink staining and cryptococcal antigen testing.'),
   S('MI 9.2', 'Describe cryptococcosis as an opportunistic infection in advanced HIV.')],
  ['Cryptococcal meningitis'], organs=['meninges', 'lung'])
c('Mucormycosis', D, IM, [
   S('MI 9.2', 'Describe rhino-orbito-cerebral mucormycosis in uncontrolled diabetes and steroid use, broad aseptate hyphae on KOH, and urgent treatment.')],
  ['Zygomycosis', 'Black fungus'], organs=['nose', 'paranasal-sinuses', 'brain'])
c('Toxoplasmosis', D, IM, [
   S('MI 9.2', 'Describe toxoplasmosis in pregnancy and in HIV (ring-enhancing brain lesions), its transmission and serology.')],
  ['Toxoplasma infection'], organs=['brain', 'placenta'])
c('Epstein-Barr virus infection', D, IM, [
   S('MI 7.1', 'Describe infectious mononucleosis: pharyngitis, lymphadenopathy, atypical lymphocytes and heterophile antibody test.'),
   S('MI 9.4', 'Describe Epstein-Barr virus as an oncogenic virus (Burkitt lymphoma, nasopharyngeal carcinoma).')],
  ['Infectious mononucleosis', 'EBV infection', 'Glandular fever'], organs=['pharynx', 'lymph-nodes'])
c('Hepatitis B', D, IM, [
   S('MI 4.7', 'Describe hepatitis B transmission, acute and chronic infection and its complications.'),
   S('MI 4.8', 'Interpret hepatitis B serological markers (HBsAg, anti-HBc IgM, HBeAg, anti-HBs) and describe vaccination.')],
  ['HBV infection', 'Hepatitis B virus infection'], organs=['liver'])
