"""ACCEPTANCE APPROVED by the owner (2026-11-26 04:20 IST: "Do it"). Paediatrics concept splits (prepared 2026-11-25 22:20 IST at the owner's request
"prepare one the same way as Surgery"; needs owner go-ahead before any production write). Adds specific concepts
beside broad Paediatrics concepts, which stay as umbrella concepts with their existing bindings (same pattern as
surgery_splits_v1.py). Existing identities found by name (Nephrotic syndrome, Thalassaemia, Sickle cell disease,
Pneumonia, Neural tube defects, Tracheo-oesophageal fistula, Anorectal malformations, Intussusception, Infantile
hypertrophic pyloric stenosis) are linked, not duplicated. Enrichment is drafted in
ops/nmc/reviews/2026-11-25-paediatrics-splits-enrichment-proposed.json. Wordings are original AI drafts; not
clinical approval or learner release."""
EXISTING = {}
SUBJECT = 'pediatrics'
SUBJECTS = ('pediatrics',)
SUBJECT_NAME = 'Paediatrics'
BATCH_KIND = 'concept batch'
VERSION = 'splits-v1'
BATCH_DATE = '20261125'
PROPOSED_ONLY = False
CONCEPT_TYPES = ('structure', 'function', 'disorder', 'clinical-finding', 'investigation',
                 'clinical-skill', 'intervention', 'field')
EVIDENCED_SUBJECTS_ONLY = True
SCOPE_CODES = ('PE19.5', 'PE19.8', 'PE19.15', 'PE19.16', 'PE19.17', 'PE22.1', 'PE22.2', 'PE23.12', 'PE23.15',
               'PE25.6', 'PE26.4', 'PE27.11', 'PE30.1', 'PE30.2', 'PE30.5', 'PE31.10', 'PE31.11')
C = []
def c(label, kind, system, links, aliases=(), expected=(), organs=(), task=None):
    d = {'label': label, 'aliases': list(aliases), 'system': system, 'links': links, 'extraSubjects': list(expected),
         'conceptType': kind, 'umbrella': False, 'organs': list(organs)}
    if task: d['task'] = task
    C.append(d)
S = lambda code, text: (code, text)
D = 'disorder'
GI, RS, CV, HM, NV, EN, IM, MS = 'gastrointestinal', 'respiratory', 'cardiovascular', 'haematological', 'nervous', 'endocrine', 'immune', 'musculoskeletal'
# Newborn
c('Bilirubin encephalopathy', D, NV, [
   S('PE19.15', 'Describe acute bilirubin encephalopathy and kernicterus, their risk factors and prevention by timely phototherapy and exchange transfusion.')],
  ['Kernicterus', 'Acute bilirubin encephalopathy'], organs=['brain'])
c('Biliary atresia', D, GI, [
   S('PE19.15', 'Recognise conjugated jaundice with pale stools in an infant as possible biliary atresia and explain urgent referral.'),
   S('PE23.15', 'Describe biliary atresia as a cause of chronic liver disease and the timing of Kasai portoenterostomy.')],
  ['Extrahepatic biliary atresia'], organs=['liver', 'gallbladder'])
c('Hyaline membrane disease', D, RS, [
   S('PE19.5', 'Describe surfactant deficiency in preterm babies, its presentation, chest X-ray and management with antenatal steroids, CPAP and surfactant.')],
  ['Respiratory distress syndrome of the newborn', 'Surfactant deficiency', 'Neonatal respiratory distress syndrome'], organs=['lung'])
c('Transient tachypnoea of the newborn', D, RS, [
   S('PE19.5', 'Describe transient tachypnoea of the newborn, its risk factors (caesarean birth), course and supportive care.')],
  ['Wet lung', 'TTN'], organs=['lung'])
c('Meconium aspiration syndrome', D, RS, [
   S('PE19.5', 'Describe meconium aspiration syndrome, its complications (pneumothorax, pulmonary hypertension) and management.')],
  ['Meconium aspiration'], organs=['lung'])
c('Necrotising enterocolitis', D, GI, [
   S('PE19.8', 'Describe necrotising enterocolitis in preterm babies, its signs, staging, X-ray findings and management.')],
  ['NEC'], organs=['small-intestine', 'colon'])
c('Retinopathy of prematurity', D, 'special-senses', [
   S('PE19.17', 'Describe the risk factors, screening schedule and treatment of retinopathy of prematurity.')],
  ['ROP'], organs=['retina', 'eye'])
c('Congenital diaphragmatic hernia', D, RS, [
   S('PE19.16', 'Recognise congenital diaphragmatic hernia at birth and describe initial stabilisation and referral.')],
  ['Bochdalek hernia', 'CDH'], organs=['diaphragm', 'lung'])
c('Abdominal wall defects', D, GI, [
   S('PE19.16', 'Compare gastroschisis and omphalocele by appearance, associations and initial care.')],
  ['Gastroschisis', 'Omphalocele', 'Exomphalos'], organs=['abdominal-wall'])
# Heart
c('Ventricular septal defect', D, CV, [
   S('PE22.1', 'Describe the haemodynamics, murmur, complications and management of ventricular septal defect.')],
  ['VSD'], organs=['heart'])
c('Atrial septal defect', D, CV, [
   S('PE22.1', 'Describe the haemodynamics, fixed split second heart sound and management of atrial septal defect.')],
  ['Ostium secundum defect'], organs=['heart'])
c('Patent ductus arteriosus', D, CV, [
   S('PE22.1', 'Describe the continuous murmur, bounding pulses, preterm association and closure options of patent ductus arteriosus.')],
  ['PDA', 'Persistent ductus arteriosus'], organs=['heart', 'arteries'])
c('Coarctation of the aorta', D, CV, [
   S('PE22.1', 'Describe the presentation (absent femoral pulses, upper limb hypertension), associations and treatment of coarctation of the aorta.')],
  ['Aortic coarctation'], organs=['arteries', 'heart'])
c('Tetralogy of Fallot', D, CV, [
   S('PE22.2', 'Describe the four components, cyanotic spells, chest X-ray and management of tetralogy of Fallot.')],
  ['TOF (tetralogy)', 'Fallot tetralogy', 'Hypercyanotic spells'], organs=['heart'])
c('Transposition of the great arteries', D, CV, [
   S('PE22.2', 'Describe transposition of the great arteries as a cause of severe neonatal cyanosis and its emergency management.')],
  ['TGA', 'D-transposition'], organs=['heart', 'arteries'])
# Respiratory
c('Bronchiolitis', D, RS, [
   S('PE25.6', 'Describe the cause (RSV), presentation and supportive management of bronchiolitis in infants.')],
  ['Acute bronchiolitis', 'RSV bronchiolitis'], organs=['lung'])
c('Empyema thoracis', D, RS, [
   S('PE25.6', 'Describe empyema complicating pneumonia in children, its diagnosis and drainage.')],
  ['Empyema', 'Pleural empyema'], ['surgery'], ['pleura', 'lung'])
# Infections
c('Measles', D, IM, [
   S('PE31.10', 'Describe the prodrome, Koplik spots, rash, complications and vitamin A treatment of measles.')],
  ['Rubeola'], organs=['skin', 'lung'])
c('Mumps', D, IM, [
   S('PE31.10', 'Describe parotitis and the complications (orchitis, meningitis, pancreatitis) of mumps.')],
  ['Epidemic parotitis'], organs=['salivary-gland', 'testis'])
c('Rubella', D, IM, [
   S('PE31.10', 'Describe postnatal rubella and the importance of preventing congenital rubella syndrome by vaccination.')],
  ['German measles'], organs=['skin', 'lymph-nodes'])
c('Pertussis', D, RS, [
   S('PE31.11', 'Describe the stages, complications and treatment of pertussis in infants.')],
  ['Whooping cough'], organs=['lung', 'trachea'])
c('Diphtheria', D, RS, [
   S('PE31.11', 'Describe the membrane, toxin complications (myocarditis, neuritis) and antitoxin treatment of diphtheria.')],
  ['Faucial diphtheria'], organs=['pharynx', 'larynx', 'heart'])
c('Tetanus', D, NV, [
   S('PE31.11', 'Describe neonatal and childhood tetanus, its prevention by immunisation and clean delivery, and its management.')],
  ['Neonatal tetanus', 'Lockjaw'], organs=['muscle'])
# Blood
c('Hereditary spherocytosis', D, HM, [
   S('PE26.4', 'Describe the inheritance, features (jaundice, splenomegaly, spherocytes), tests and management of hereditary spherocytosis.')],
  ['Spherocytosis'], organs=['blood', 'spleen'])
c('G6PD deficiency', D, HM, [
   S('PE26.4', 'Describe G6PD deficiency, its triggers of acute haemolysis and their avoidance.')],
  ['Glucose-6-phosphate dehydrogenase deficiency', 'Favism'], organs=['blood'])
# Neuromuscular
c('Spinal muscular atrophy', D, NV, [
   S('PE27.11', 'Describe spinal muscular atrophy as a cause of the floppy weak infant with absent reflexes and fasciculations.')],
  ['SMA', 'Werdnig-Hoffmann disease'], organs=['spinal-cord', 'muscle'])
# Endocrine
c('Congenital hypothyroidism', D, EN, [
   S('PE30.1', 'Describe the causes, features and early levothyroxine treatment of congenital hypothyroidism.'),
   S('PE30.2', 'Interpret newborn screening TSH results and plan confirmatory tests.')],
  ['Cretinism', 'Neonatal hypothyroidism'], organs=['thyroid'])
c('Congenital adrenal hyperplasia', D, EN, [
   S('PE30.5', 'Describe 21-hydroxylase deficiency as a cause of ambiguous genitalia and salt-wasting crisis and its management.')],
  ['CAH', '21-hydroxylase deficiency'], organs=['adrenal'])
# Gut
c('Coeliac disease', D, GI, [
   S('PE23.12', 'Describe the presentation, serology, biopsy and gluten-free treatment of coeliac disease in children.')],
  ['Gluten-sensitive enteropathy', 'Celiac disease'], organs=['small-intestine'])
c('Cystic fibrosis', D, RS, [
   S('PE23.12', 'Describe cystic fibrosis as a cause of malabsorption and recurrent chest infection, the sweat test and management.')],
  ['Mucoviscidosis'], organs=['lung', 'pancreas'])
