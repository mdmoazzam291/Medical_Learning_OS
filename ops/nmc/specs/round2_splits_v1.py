"""ACCEPTED in production 2026-11-25T23:50:51Z (batch nmc-cross-subject-concepts-round2-splits-v1-20261126, 29 identities, pairs digest 38f429b1…1ec4). Round-2 splits across subjects, prepared on the owner's go-ahead (2026-11-26 05:16 IST "Do A", replying to the
second recheck that listed about 30 specific concepts named in existing NMC rows). Adds specific concepts beside
broad concepts (Leukaemias, Bone tumours, Musculoskeletal deformities, Inflammatory arthritis, Degenerative spine
disease, Rickettsial infections, Arboviral infections, Pesticide poisoning, Drug poisoning, Copper metabolism,
Portal hypertension, Retinal disorders, Parasitic infections in children, Substance use disorders), which keep
their existing bindings (same pattern as surgery_splits_v1.py). Wordings are original AI drafts; not clinical
approval or learner release."""
EXISTING = {}
SUBJECT = 'cross-subject'
SUBJECTS = ('pathology', 'orthopaedics', 'anatomy', 'medicine', 'pediatrics', 'forensic-medicine', 'biochemistry',
            'ophthalmology', 'psychiatry')
SUBJECT_NAME = 'Cross-subject'
BATCH_KIND = 'concept batch'
VERSION = 'round2-splits-v1'
BATCH_DATE = '20261126'
PROPOSED_ONLY = False
CONCEPT_TYPES = ('structure', 'function', 'disorder', 'clinical-finding', 'investigation',
                 'clinical-skill', 'intervention', 'field')
EVIDENCED_SUBJECTS_ONLY = True
SCOPE_CODES = ('PA 18.2', 'PA32.2', 'OR10.1', 'OR12.1', 'AN19.6', 'OR5.1', 'OR6.1', 'GM26.20', 'PE31.13', 'GM22.6',
               'GM22.7', 'PE14.2', 'PE14.3', 'FM13.15', 'FM13.17', 'FM13.18', 'BC9.1', 'PA24.5', 'GM 5.5', 'AN47.11',
               'GM 5.15', 'OP9.4', 'PE31.14', 'PS 3.1', 'FM13.20')
C = []
def c(label, kind, system, links, aliases=(), expected=(), organs=(), task=None):
    d = {'label': label, 'aliases': list(aliases), 'system': system, 'links': links, 'extraSubjects': list(expected),
         'conceptType': kind, 'umbrella': False, 'organs': list(organs)}
    if task: d['task'] = task
    C.append(d)
S = lambda code, text: (code, text)
D = 'disorder'
HM, MS, IM, GI, NV, SS, G = 'haematological', 'musculoskeletal', 'immune', 'gastrointestinal', 'nervous', 'special-senses', 'general'
# Leukaemias (PA 18.2)
c('Acute myeloid leukaemia', D, HM, [
   S('PA 18.2', 'Describe acute myeloid leukaemia: myeloblasts with Auer rods, representative genetic changes such as t(15;17) in acute promyelocytic leukaemia, and the blood and marrow findings.')],
  ['AML', 'Acute myelogenous leukaemia'], organs=['blood'])
c('Chronic myeloid leukaemia', D, HM, [
   S('PA 18.2', 'Describe chronic myeloid leukaemia: the Philadelphia chromosome t(9;22) and BCR-ABL1, marked leucocytosis with a left shift and basophilia, splenomegaly and its phases.')],
  ['CML', 'Chronic myelogenous leukaemia'], organs=['blood', 'spleen'])
c('Chronic lymphocytic leukaemia', D, HM, [
   S('PA 18.2', 'Describe chronic lymphocytic leukaemia: an older-adult disease of mature B lymphocytes with smudge cells, lymphadenopathy and immune complications.')],
  ['CLL'], organs=['blood', 'lymph-nodes'])
# Bone tumours (PA32.2, OR10.1)
c('Osteosarcoma', D, MS, [
   S('PA32.2', 'Describe osteosarcoma: adolescent metaphyseal tumour around the knee, malignant osteoid, sunburst and Codman triangle on imaging, and lung metastasis.'),
   S('OR10.1', 'Outline the presentation, imaging, biopsy and referral of a suspected osteosarcoma.')],
  ['Osteogenic sarcoma'], organs=['bone'])
c('Ewing sarcoma', D, MS, [
   S('PA32.2', 'Describe Ewing sarcoma: a small round blue cell tumour of the diaphysis in children with t(11;22), onion-peel periosteal reaction and fever that mimics infection.'),
   S('OR10.1', 'Outline how Ewing sarcoma is distinguished from osteomyelitis and referred.')],
  [], organs=['bone'])
c('Giant cell tumour of bone', D, MS, [
   S('PA32.2', 'Describe giant cell tumour of bone: an epiphyseal tumour of young adults after physeal closure with osteoclast-like giant cells and a soap-bubble appearance.'),
   S('OR10.1', 'Outline the presentation, imaging and management principles of giant cell tumour of bone.')],
  ['Osteoclastoma', 'GCT of bone'], organs=['bone'])
c('Osteochondroma', D, MS, [
   S('PA32.2', 'Describe osteochondroma: the commonest benign bone tumour, a cartilage-capped metaphyseal outgrowth, and the warning signs of malignant change.'),
   S('OR10.1', 'Outline the presentation and indications for removal of an osteochondroma.')],
  ['Exostosis'], organs=['bone'])
# Deformities (OR12.1, AN19.6)
c('Congenital talipes equinovarus', D, MS, [
   S('OR12.1', 'Describe the deformity, assessment and Ponseti management of congenital talipes equinovarus.'),
   S('AN19.6', 'Explain the anatomical basis of the deformity in clubfoot.')],
  ['Club foot', 'Clubfoot', 'CTEV'], organs=['lower-limb', 'bone'])
c('Developmental dysplasia of the hip', D, MS, [
   S('OR12.1', 'Describe the risk factors, Ortolani and Barlow tests, ultrasound screening and age-based treatment of developmental dysplasia of the hip.')],
  ['DDH', 'Congenital dislocation of the hip'], organs=['lower-limb', 'joint'])
c('Scoliosis', D, MS, [
   S('OR12.1', 'Describe the types of scoliosis, the forward bend test, Cobb angle measurement and indications for bracing and surgery.')],
  ['Adolescent idiopathic scoliosis'], organs=['spine'])
# Arthritis and spine (OR5.1, OR6.1)
c('Axial spondyloarthritis', D, MS, [
   S('OR5.1', 'Describe inflammatory back pain, sacroiliitis, HLA-B27, extra-articular features and imaging in axial spondyloarthritis.')],
  ['Ankylosing spondylitis', 'Radiographic axial spondyloarthritis'], organs=['spine', 'joint'])
c('Lumbar disc prolapse', D, MS, [
   S('OR6.1', 'Describe lumbar disc prolapse: radicular leg pain, straight leg raising, root-level signs, cauda equina red flags, MRI and management.')],
  ['Prolapsed intervertebral disc', 'PIVD', 'Slipped disc'], organs=['spine', 'peripheral-nerves'])
c('Cervical spondylosis', D, MS, [
   S('OR6.1', 'Describe cervical spondylosis with radiculopathy and myelopathy, their findings, imaging and management.')],
  ['Cervical spondylotic myelopathy'], organs=['spine', 'spinal-cord'])
# Infections (GM26.20, PE31.13)
c('Scrub typhus', D, IM, [
   S('GM26.20', 'Describe scrub typhus: Orientia tsutsugamushi spread by chigger mites, eschar, fever with rash, complications and doxycycline treatment.')],
  ['Tsutsugamushi disease'], organs=['skin', 'arteries'])
c('Chikungunya', D, IM, [
   S('PE31.13', 'Describe chikungunya: Aedes-borne fever with severe polyarthralgia, rash and prolonged joint pain, and how it differs from dengue.')],
  ['Chikungunya fever'], organs=['joint'])
# Poisoning (GM22.6-22.7, PE14.2-14.3, FM13.15-13.18)
c('Organophosphate poisoning', D, G, [
   S('GM22.6', 'Describe the cholinergic crisis of organophosphate poisoning, the intermediate syndrome and treatment with atropine and oximes.'),
   S('PE14.2', 'Describe the recognition, stabilisation and management of organophosphate poisoning in children.'),
   S('FM13.15', 'Describe the mechanism, signs and medicolegal aspects of organophosphate poisoning.')],
  ['OP poisoning', 'Organophosphorus poisoning'], organs=['peripheral-nerves', 'lung'])
c('Aluminium phosphide poisoning', D, G, [
   S('GM22.7', 'Describe aluminium phosphide poisoning: phosphine release, refractory shock and arrhythmias, and supportive care.'),
   S('FM13.15', 'Describe the mechanism, fatal dose, signs and post-mortem findings of aluminium phosphide poisoning.')],
  ['Celphos poisoning', 'Phosphide poisoning'], organs=['heart'])
c('Paracetamol poisoning', D, G, [
   S('PE14.3', 'Describe the clinical course, treatment nomogram and N-acetylcysteine treatment of paracetamol poisoning in children.'),
   S('FM13.17', 'Describe the toxic metabolite, phases of liver injury and treatment of paracetamol poisoning.')],
  ['Acetaminophen poisoning', 'Paracetamol overdose'], organs=['liver'])
c('Opioid poisoning', D, G, [
   S('FM13.18', 'Describe the triad of coma, pinpoint pupils and respiratory depression in opioid poisoning and its reversal with naloxone.')],
  ['Opioid overdose', 'Morphine poisoning'], organs=['brain', 'lung'])
# Copper (BC9.1)
c('Wilson disease', D, GI, [
   S('BC9.1', 'Explain the ATP7B defect in Wilson disease, low ceruloplasmin, copper accumulation in the liver and brain, and Kayser-Fleischer rings.')],
  ['Hepatolenticular degeneration'], organs=['liver', 'brain'])
c('Menkes disease', D, G, [
   S('BC9.1', 'Explain the ATP7A defect in Menkes disease, copper deficiency in tissues, kinky hair and neurodegeneration.')],
  ['Kinky hair disease'], organs=['brain', 'skin'])
# Portal hypertension (PA24.5, GM 5.5, AN47.11, GM 5.15)
c('Ascites', 'clinical-finding', GI, [
   S('PA24.5', 'Explain how portal hypertension, low albumin and sodium retention produce ascites.'),
   S('GM 5.5', 'Describe the assessment of ascites, the serum-ascites albumin gradient, spontaneous bacterial peritonitis and management with salt restriction, diuretics and paracentesis.')],
  [], organs=['peritoneum'])
c('Oesophageal varices', D, GI, [
   S('PA24.5', 'Explain how portosystemic collaterals at the gastro-oesophageal junction form varices.'),
   S('AN47.11', 'Explain the anatomical basis of haematemesis from oesophageal varices.'),
   S('GM 5.15', 'Describe the resuscitation, vasoactive drugs, antibiotics and endoscopic banding for variceal bleeding, and prevention with beta-blockers.')],
  ['Esophageal varices', 'Variceal bleeding'], organs=['oesophagus'])
# Retina (OP9.4)
c('Retinal detachment', D, SS, [
   S('OP9.4', 'Describe the types of retinal detachment, its warning symptoms of floaters, flashes and a curtain, and the urgency of referral.')],
  ['Rhegmatogenous retinal detachment'], organs=['retina'])
c('Hypertensive retinopathy', D, SS, [
   S('OP9.4', 'Describe the fundus changes and grading of hypertensive retinopathy and their meaning for blood pressure control.')],
  [], organs=['retina'])
# Parasites (PE31.14)
c('Soil-transmitted helminthiasis', D, IM, [
   S('PE31.14', 'Describe ascariasis, hookworm and whipworm infection in children, anaemia and growth effects, and deworming.')],
  ['Ascariasis', 'Intestinal worms'], organs=['small-intestine'])
c('Giardiasis', D, IM, [
   S('PE31.14', 'Describe giardiasis in children: chronic diarrhoea and malabsorption, stool diagnosis and treatment.')],
  [], organs=['small-intestine'])
# Substance use (PS 3.1, FM13.20)
c('Alcohol use disorder', D, NV, [
   S('PS 3.1', 'Recognise harmful alcohol use and dependence, withdrawal and delirium tremens, screening, detoxification and relapse prevention.')],
  ['Alcohol dependence', 'Alcoholism'], organs=['brain', 'liver'])
c('Tobacco use disorder', D, NV, [
   S('PS 3.1', 'Recognise nicotine dependence and outline brief advice, nicotine replacement and other cessation treatment.'),
   S('FM13.20', 'Describe the toxicology of nicotine and the health effects of tobacco use.')],
  ['Nicotine dependence'], organs=['brain', 'lung'])
