"""General Surgery concept splits (prepared 2026-11-25; owner go-ahead 2026-11-25 21:50 IST: "Apply the surgery
splits and move to next subject"). 76 concepts in three batches. Adds specific concepts beside broad Surgery concepts, which stay as umbrella concepts
with their existing bindings, the same pattern as anaesthesia_splits_v1.py:
Oesophageal disorders -> Oesophageal cancer (existing identity reused);
Surgical disorders of the stomach -> Infantile hypertrophic pyloric stenosis;
Surgical bowel disorders -> Intestinal obstruction, Intussusception, Volvulus;
Anorectal disorders -> Haemorrhoids, Anal fissure, Fistula-in-ano;
Skin and soft tissue infections -> Pilonidal sinus;
Liver -> Liver abscess, Hydatid disease;
Biliary tract disease -> Cholangiocarcinoma;
Gangrene / skin infections -> Diabetic foot;
Soft tissue injuries / Liver / Spleen -> Abdominal trauma;
Wound healing / Wound care -> Skin grafts and flaps, Hypertrophic scars and keloids.
Enrichment for these concepts (links, misconceptions, recall prompts, pairs, tags, presentations) is drafted in
ops/nmc/reviews/2026-11-25-surgery-splits-enrichment-proposed.json and is applied only after acceptance.
Wordings are original AI drafts; not clinical approval or learner release."""
EXISTING = {'Oesophageal cancer': 'C-8c315904-a03a-4698-98c8-8d45ce28727f'}  # accepted identity found by the name check; SU28.6 binds to it
SUBJECT = 'surgery'
SUBJECTS = ('surgery', 'paediatrics')
SUBJECT_NAME = 'General Surgery'
BATCH_KIND = 'concept batch'
VERSION = 'splits-v1'
BATCH_DATE = '20261125'
PROPOSED_ONLY = False
CONCEPT_TYPES = ('structure', 'function', 'disorder', 'clinical-finding', 'investigation',
                 'clinical-skill', 'intervention', 'field')
EVIDENCED_SUBJECTS_ONLY = True
SCOPE_CODES = ('SU28.6', 'SU28.8', 'SU28.14', 'SU28.17', 'SU18.1', 'SU28.10', 'SU28.12', 'SU27.4',
               'SU17.7', 'SU28.11', 'SU5.1', 'SU5.3')
C = []
def c(label, kind, system, links, aliases=(), expected=(), organs=(), task=None):
    d = {'label': label, 'aliases': list(aliases), 'system': system, 'links': links, 'extraSubjects': list(expected),
         'conceptType': kind, 'umbrella': False, 'organs': list(organs)}
    if task: d['task'] = task
    C.append(d)
S = lambda code, text: (code, text)
D, IV = 'disorder', 'intervention'
GI, IN, MS = 'gastrointestinal', 'integumentary', 'musculoskeletal'
c('Oesophageal cancer', D, GI, [
   S('SU28.6', 'Describe the risk factors, types (squamous and adenocarcinoma), presentation with progressive dysphagia, staging investigations and treatment principles of oesophageal carcinoma.')],
  [], organs=['oesophagus'])
c('Infantile hypertrophic pyloric stenosis', D, GI, [
   S('SU28.8', 'Describe the presentation, metabolic disturbance, diagnosis and surgical treatment of infantile hypertrophic pyloric stenosis.')],
  ['Pyloric stenosis', 'IHPS', 'Congenital hypertrophic pyloric stenosis'], ['paediatrics'], ['stomach'])
c('Intestinal obstruction', D, GI, [
   S('SU28.14', 'Describe the causes, pathophysiology, clinical features, imaging and management of small and large bowel obstruction, including signs of strangulation.')],
  ['Bowel obstruction', 'Small bowel obstruction', 'Large bowel obstruction', 'Acute intestinal obstruction'], organs=['small-intestine', 'colon'])
c('Intussusception', D, GI, [
   S('SU28.14', 'Describe the presentation, diagnosis and management of intussusception in infants and adults, including non-operative reduction.')],
  ['Ileocolic intussusception'], ['paediatrics'], ['small-intestine', 'colon'])
c('Volvulus', D, GI, [
   S('SU28.14', 'Describe sigmoid, caecal and midgut volvulus, their presentation, imaging signs and management.')],
  ['Sigmoid volvulus', 'Midgut volvulus', 'Caecal volvulus'], organs=['colon', 'small-intestine'])
c('Haemorrhoids', D, GI, [
   S('SU28.17', 'Describe the anatomy, grading, presentation and management of internal and external haemorrhoids.')],
  ['Piles', 'Internal haemorrhoids', 'External haemorrhoids'], organs=['rectum-anus'])
c('Anal fissure', D, GI, [
   S('SU28.17', 'Describe the cause, presentation and medical and surgical management of acute and chronic anal fissure.')],
  ['Fissure-in-ano', 'Fissure in ano'], organs=['rectum-anus'])
c('Fistula-in-ano', D, GI, [
   S('SU28.17', 'Describe the cryptoglandular origin, classification, Goodsall rule, investigation and management of fistula-in-ano and perianal abscess.')],
  ['Anal fistula', 'Perianal fistula', 'Perianal abscess'], organs=['rectum-anus'])
c('Pilonidal sinus', D, IN, [
   S('SU18.1', 'Describe the cause, presentation and management of pilonidal sinus and abscess.')],
  ['Pilonidal disease', 'Pilonidal abscess'], organs=['skin', 'back'])
c('Liver abscess', D, GI, [
   S('SU28.10', 'Compare amoebic and pyogenic liver abscess by cause, presentation, imaging and treatment, including drainage.')],
  ['Amoebic liver abscess', 'Pyogenic liver abscess'], organs=['liver'])
c('Hydatid disease', D, GI, [
   S('SU28.10', 'Describe the life cycle of Echinococcus, presentation, imaging and treatment of hydatid cyst of the liver and lung.')],
  ['Hydatid cyst', 'Echinococcosis', 'Cystic echinococcosis'], organs=['liver', 'lung'])
c('Cholangiocarcinoma', D, GI, [
   S('SU28.12', 'Describe the risk factors, presentation with obstructive jaundice, investigation and treatment principles of cholangiocarcinoma and gallbladder carcinoma.')],
  ['Bile duct cancer', 'Klatskin tumour', 'Gallbladder carcinoma'], organs=['gallbladder', 'liver'])
c('Diabetic foot', D, IN, [
   S('SU27.4', 'Describe the neuropathic, ischaemic and infective components of diabetic foot, Wagner grading, and principles of prevention, debridement and amputation.'),
   S('SU18.1', 'Describe diabetic foot infections and their management priorities.')],
  ['Diabetic foot ulcer', 'Diabetic foot infection'], ['medicine'], ['lower-limb', 'skin'])
c('Abdominal trauma', D, GI, [
   S('SU17.7', 'Describe blunt and penetrating abdominal injury patterns and the role of FAST, CT and laparotomy.'),
   S('SU28.10', 'Describe the grading and management of liver injury.'),
   S('SU28.11', 'Describe the grading and management of splenic injury, including splenic preservation.')],
  ['Blunt abdominal trauma', 'Penetrating abdominal trauma', 'Abdominal injury'], organs=['liver', 'spleen', 'abdominal-wall'])
c('Skin grafts and flaps', IV, IN, [
   S('SU5.3', 'Describe split- and full-thickness skin grafts and local and distant flaps, their indications and the causes of graft failure.')],
  ['Skin graft', 'Split-thickness skin graft', 'Full-thickness skin graft', 'Flap'], organs=['skin'])
c('Hypertrophic scars and keloids', D, IN, [
   S('SU5.1', 'Compare hypertrophic scars and keloids by cause, appearance and management.')],
  ['Keloid', 'Hypertrophic scar'], organs=['skin'])

# ---- Batch 2 (added 2026-11-25 16:30 IST, accepted with the same go-ahead) ----
SCOPE_CODES = SCOPE_CODES + ('SU18.2', 'SU18.3', 'SU28.1', 'SU28.2', 'SU28.3', 'SU28.16', 'SU24.3',
                             'SU27.1', 'SU22.3', 'SU22.4', 'SU23.3', 'SU25.2', 'SU29.2', 'SU17.10')
RS, EN, CV, RP, UR = 'respiratory', 'endocrine', 'cardiovascular', 'reproductive', 'renal'
c('Lipoma', D, IN, [
   S('SU18.2', 'Describe the features, variants and management of lipoma, the commonest benign soft tissue tumour.'),
   S('SU18.3', 'Demonstrate the examination of a lipoma (slip sign, lobulation) and distinguish it from other subcutaneous swellings.')],
  ['Subcutaneous lipoma'], organs=['skin'])
c('Epidermoid cyst', D, IN, [
   S('SU18.2', 'Describe the origin, features, complications and excision of epidermoid (sebaceous) cysts.')],
  ['Sebaceous cyst', 'Epidermal cyst', 'Infundibular cyst'], organs=['skin'])
c('Dermoid cyst', D, IN, [
   S('SU18.2', 'Compare sequestration and implantation dermoid cysts by site, features and management.')],
  ['Sequestration dermoid', 'Implantation dermoid', 'External angular dermoid'], organs=['skin', 'head-neck'])
c('Chronic ulcers', D, IN, [
   S('SU5.3', 'Classify ulcers (venous, arterial, neuropathic, pressure, malignant, tuberculous) and describe their examination and management.')],
  ['Ulcer', 'Leg ulcer', 'Venous ulcer', 'Pressure ulcer', 'Marjolin ulcer'], organs=['skin', 'lower-limb'])
c('Necrotising fasciitis', D, IN, [
   S('SU18.1', 'Describe the causes, early signs, investigation and urgent surgical management of necrotising soft tissue infections, including Fournier gangrene.')],
  ['Necrotising soft tissue infection', 'Fournier gangrene'], organs=['skin', 'muscle'])
c('Gas gangrene', D, MS, [
   S('SU27.4', 'Describe the cause, features and urgent management of gas gangrene (clostridial myonecrosis).')],
  ['Clostridial myonecrosis'], ['microbiology'], ['muscle'])
c('Inguinal hernia', D, GI, [
   S('SU28.1', 'Compare direct and indirect inguinal hernias by anatomy, presentation and repair.'),
   S('SU28.2', 'Demonstrate examination of the groin and distinguish direct from indirect inguinal hernia.')],
  ['Direct inguinal hernia', 'Indirect inguinal hernia', 'Inguinoscrotal hernia'], organs=['abdominal-wall'])
c('Femoral hernia', D, GI, [
   S('SU28.1', 'Describe the anatomy, presentation, high strangulation risk and repair of femoral hernia.')],
  ['Femoral canal hernia'], organs=['abdominal-wall', 'lower-limb'])
c('Ventral hernias', D, GI, [
   S('SU28.1', 'Describe umbilical, paraumbilical, epigastric, incisional and Spigelian hernias and their management.')],
  ['Umbilical hernia', 'Paraumbilical hernia', 'Incisional hernia', 'Epigastric hernia'], organs=['abdominal-wall'])
c('Perforated peptic ulcer', D, GI, [
   S('SU28.8', 'Describe the presentation, imaging and surgical management of perforated peptic ulcer.'),
   S('SU28.3', 'Relate perforated peptic ulcer to the clinical pattern of generalised peritonitis.')],
  ['Peptic perforation', 'Duodenal ulcer perforation'], organs=['stomach', 'small-intestine', 'peritoneum'])
c('Achalasia cardia', D, GI, [
   S('SU28.6', 'Describe the pathophysiology, presentation, investigation and treatment of achalasia cardia.')],
  ['Achalasia', 'Cardiospasm'], organs=['oesophagus'])
c('Choledocholithiasis', D, GI, [
   S('SU28.12', 'Describe common bile duct stones, their presentation with jaundice and cholangitis, investigation (MRCP, ERCP) and management.')],
  ['Common bile duct stones', 'CBD stones'], organs=['gallbladder', 'liver'])
# Chronic pancreatitis: already an alias of the accepted Pancreatitis identity (name check 2026-11-25), so no new concept.
c('Pancreatic pseudocyst', D, GI, [
   S('SU24.3', 'Describe the formation, complications and drainage of pancreatic pseudocyst.')],
  ['Pseudocyst of pancreas'], organs=['pancreas'])
c('Meckel diverticulum', D, GI, [
   S('SU28.14', 'Describe the embryology, complications (bleeding, obstruction, diverticulitis) and management of Meckel diverticulum.')],
  ["Meckel's diverticulum"], ['paediatrics'], ['small-intestine'])
c('Diverticular disease', D, GI, [
   S('SU28.14', 'Describe colonic diverticulosis and diverticulitis, their complications and management.')],
  ['Diverticulitis', 'Diverticulosis', 'Colonic diverticula'], organs=['colon'])
c('Rectal prolapse', D, GI, [
   S('SU28.17', 'Compare mucosal and full-thickness rectal prolapse and their management.')],
  ['Procidentia', 'Prolapse rectum'], organs=['rectum-anus'])
c('Anorectal malformations', D, GI, [
   S('SU28.16', 'Describe high and low anorectal malformations, their associations and initial management.')],
  ['Imperforate anus'], ['paediatrics'], ['rectum-anus'])
c('Tracheo-oesophageal fistula', D, GI, [
   S('SU28.6', 'Describe the types, presentation and initial management of oesophageal atresia with tracheo-oesophageal fistula.')],
  ['Oesophageal atresia', 'TOF'], ['paediatrics'], ['oesophagus', 'trachea'])
c('Thromboangiitis obliterans', D, CV, [
   S('SU27.1', 'Describe the link with smoking, features, investigation and management of thromboangiitis obliterans.')],
  ["Buerger's disease", 'Buerger disease', 'TAO'], organs=['arteries', 'lower-limb'])
c('Acute mesenteric ischaemia', D, GI, [
   S('SU28.14', 'Describe the causes, presentation with pain out of proportion to signs, investigation and urgent management of acute mesenteric ischaemia.')],
  ['Mesenteric ischaemia', 'Mesenteric infarction'], organs=['small-intestine', 'arteries'])
c('Thyroglossal cyst', D, IN, [
   S('SU22.3', 'Describe the embryology, features (moves with tongue protrusion) and Sistrunk operation for thyroglossal cyst.')],
  ['Thyroglossal duct cyst'], organs=['neck', 'thyroid'])
c('Branchial cyst', D, IN, [
   S('SU18.3', 'Describe the origin, site, features and excision of branchial cyst and sinus.')],
  ['Branchial sinus', 'Branchial fistula'], organs=['neck'])
c('Cystic hygroma', D, IN, [
   S('SU18.3', 'Describe the features and management of cystic hygroma (lymphatic malformation) of the neck.')],
  ['Lymphatic malformation', 'Cystic lymphangioma'], ['paediatrics'], ['neck', 'lymphatics'])
c('Thyroidectomy', IV, EN, [
   S('SU22.4', 'Describe the indications, preparation and complications (nerve injury, hypocalcaemia, haemorrhage, thyroid storm) of thyroidectomy.')],
  ['Total thyroidectomy', 'Hemithyroidectomy'], organs=['thyroid', 'larynx'])
c('Phaeochromocytoma', D, EN, [
   S('SU23.3', 'Describe the presentation, biochemical diagnosis, localisation and preoperative preparation of phaeochromocytoma.')],
  ['Pheochromocytoma'], ['medicine'], ['adrenal'])
c('Breast abscess', D, RP, [
   S('SU25.2', 'Describe lactational and non-lactational breast abscess and their drainage.')],
  ['Lactational breast abscess', 'Mastitis'], organs=['breast'])
c('Hypospadias', D, UR, [
   S('SU29.2', 'Describe the types, associated features and timing of repair of hypospadias.')],
  ['Hypospadias repair'], ['paediatrics'], ['urethra', 'penis'])
c('Posterior urethral valves', D, UR, [
   S('SU29.2', 'Describe the presentation, diagnosis (MCU) and management of posterior urethral valves.')],
  ['PUV'], ['paediatrics'], ['urethra', 'urinary-bladder', 'kidney'])
c('Pneumothorax', D, RS, [
   S('SU17.10', 'Compare simple, open and tension pneumothorax and their recognition and management, including chest drain insertion.')],
  ['Tension pneumothorax', 'Open pneumothorax'], ['medicine'], ['pleura', 'lung'])
c('Haemothorax', D, RS, [
   S('SU17.10', 'Describe the recognition and management of haemothorax, including massive haemothorax and indications for thoracotomy.')],
  ['Massive haemothorax'], organs=['pleura', 'chest'])
c('Flail chest', D, RS, [
   S('SU17.10', 'Describe the mechanism, paradoxical movement and management of flail chest with pulmonary contusion.')],
  ['Flail segment'], organs=['chest', 'lung'])

# ---- Batch 3 (added 2026-11-25 16:40 IST, accepted with the same go-ahead) ----
SCOPE_CODES = SCOPE_CODES + ('SU17.4', 'SU17.6', 'SU4.2', 'SU29.1', 'SU29.11', 'SU20.1', 'SU21.1', 'SU21.2',
                             'SU25.1', 'SU25.3', 'SU28.15', 'SU30.3')
NV = 'nervous'
c('Extradural haematoma', D, NV, [
   S('SU17.4', 'Describe the arterial source, lucid interval and CT appearance of extradural haematoma.'),
   S('SU17.6', 'Describe the urgency and principles of evacuation of extradural haematoma.')],
  ['Epidural haematoma'], organs=['brain', 'meninges'])
c('Subdural haematoma', D, NV, [
   S('SU17.4', 'Compare acute and chronic subdural haematoma by mechanism, risk factors and CT appearance.'),
   S('SU17.6', 'Describe the indications for surgery in subdural haematoma.')],
  ['Acute subdural haematoma', 'Chronic subdural haematoma'], organs=['brain', 'meninges'])
c('Compartment syndrome', D, MS, [
   S('SU17.7', 'Describe the causes, early features, compartment pressure and urgent fasciotomy in acute compartment syndrome.')],
  ['Acute compartment syndrome', 'Volkmann ischaemic contracture'], ['orthopaedics'], ['muscle', 'lower-limb', 'upper-limb'])
c('Acute limb ischaemia', D, CV, [
   S('SU27.1', 'Describe the causes (embolus, thrombosis), the six Ps, classification and urgent management of acute limb ischaemia.')],
  ['Acute arterial occlusion', 'Arterial embolism of limb'], organs=['arteries', 'lower-limb'])
c('Inhalation injury', D, RS, [
   S('SU4.2', 'Describe the recognition, airway risk and management of inhalation injury and carbon monoxide poisoning in burns.')],
  ['Smoke inhalation injury', 'Airway burn'], organs=['larynx', 'trachea', 'lung'])
c('Urological trauma', D, UR, [
   S('SU29.1', 'Describe renal and bladder injuries presenting with haematuria and their imaging and management.'),
   S('SU29.11', 'Describe urethral injury, its signs and why catheterisation is avoided before imaging.')],
  ['Renal trauma', 'Urethral injury', 'Bladder injury'], organs=['kidney', 'urinary-bladder', 'urethra'])
c('Haemangioma and vascular malformations', D, IN, [
   S('SU18.2', 'Compare infantile haemangioma and vascular malformations by natural history and management.')],
  ['Infantile haemangioma', 'Port-wine stain', 'Strawberry naevus', 'Vascular malformation'], ['paediatrics'], ['skin'])
c('Neurofibroma', D, IN, [
   S('SU18.2', 'Describe solitary and multiple neurofibromas, neurofibromatosis type 1 and malignant change.')],
  ['Neurofibromatosis', 'Von Recklinghausen disease'], organs=['skin', 'peripheral-nerves'])
c('Ganglion', D, MS, [
   S('SU18.2', 'Describe the origin, sites, features and management of a ganglion.')],
  ['Ganglion cyst'], ['orthopaedics'], ['upper-limb', 'joint'])
c('Furuncle and carbuncle', D, IN, [
   S('SU18.1', 'Compare furuncle and carbuncle by pathology, risk factors (diabetes) and management.')],
  ['Boil', 'Furunculosis', 'Carbuncle'], organs=['skin'])
c('Oral premalignant lesions', D, GI, [
   S('SU20.1', 'Describe leukoplakia, erythroplakia and oral submucous fibrosis, their risk of malignancy and management.')],
  ['Leukoplakia', 'Erythroplakia', 'Oral submucous fibrosis'], organs=['oral-cavity'])
c('Pleomorphic adenoma', D, GI, [
   S('SU21.2', 'Describe the features, behaviour and surgery (superficial parotidectomy) of pleomorphic adenoma.')],
  ['Mixed salivary tumour'], organs=['salivary-gland'])
c('Sialolithiasis', D, GI, [
   S('SU21.1', 'Describe salivary stones, why they are commonest in the submandibular gland, their presentation and removal.')],
  ['Salivary calculus', 'Submandibular stone'], organs=['salivary-gland'])
c('Solitary thyroid nodule', D, EN, [
   S('SU22.3', 'Describe the evaluation of a solitary thyroid nodule using TSH, ultrasound (TIRADS) and FNAC (Bethesda).')],
  ['Thyroid nodule'], organs=['thyroid'])
c('Fibroadenoma', D, RP, [
   S('SU25.2', 'Describe the features, natural history and management of fibroadenoma of the breast.')],
  ['Breast mouse', 'Giant fibroadenoma'], organs=['breast'])
c('Fibrocystic change of the breast', D, RP, [
   S('SU25.2', 'Describe fibrocystic change (ANDI), cyclical mastalgia and breast cysts and their management.')],
  ['Fibroadenosis', 'ANDI', 'Cyclical mastalgia', 'Breast cyst'], organs=['breast'])
c('Nipple discharge', D, RP, [
   S('SU25.1', 'Describe the causes of nipple discharge by colour and number of ducts and the investigation of bloody discharge.')],
  ['Bloody nipple discharge', 'Duct papilloma', 'Duct ectasia'], organs=['breast'])
c('Paget disease of the nipple', D, RP, [
   S('SU25.3', 'Describe Paget disease of the nipple, how it differs from eczema and its link with underlying carcinoma.')],
  ["Paget's disease of the nipple"], organs=['breast'])
c('Gastric outlet obstruction', D, GI, [
   S('SU28.8', 'Describe the causes, metabolic effects, investigation and management of gastric outlet obstruction in adults.')],
  ['Pyloric obstruction', 'Pyloric stenosis in adults'], organs=['stomach'])
c('Hiatus hernia', D, GI, [
   S('SU28.6', 'Compare sliding and rolling (para-oesophageal) hiatus hernia by presentation and management.')],
  ['Sliding hiatus hernia', 'Para-oesophageal hernia'], organs=['oesophagus', 'stomach', 'diaphragm'])
c('Short bowel syndrome', D, GI, [
   S('SU28.14', 'Describe the causes, adaptation and nutritional management of short bowel syndrome.')],
  ['Intestinal failure'], organs=['small-intestine'])
c('Appendicular mass and abscess', D, GI, [
   S('SU28.15', 'Describe appendicular mass and abscess and the conservative (Ochsner-Sherren) approach and drainage.')],
  ['Appendicular mass', 'Appendicular abscess', 'Ochsner-Sherren regimen'], organs=['appendix'])
c('Anal canal carcinoma', D, GI, [
   S('SU28.17', 'Describe the HPV link, presentation, nodal spread and chemoradiotherapy of anal canal carcinoma.')],
  ['Anal cancer', 'Squamous carcinoma of the anal canal'], organs=['rectum-anus'])
c('Choledochal cyst', D, GI, [
   S('SU28.12', 'Describe the types (Todani), presentation and excision of choledochal cyst.')],
  ['Choledochal cyst (Todani)'], ['paediatrics'], ['gallbladder', 'liver'])
c('Acute cholangitis', D, GI, [
   S('SU28.12', 'Describe Charcot triad and Reynolds pentad, causes, severity and urgent biliary drainage in acute cholangitis.')],
  ['Ascending cholangitis'], organs=['gallbladder', 'liver'])
c('Obstructive jaundice', D, GI, [
   S('SU28.12', 'Describe the causes, investigation pathway (ultrasound, MRCP, ERCP) and perioperative risks of surgical (obstructive) jaundice.')],
  ['Surgical jaundice', 'Extrahepatic cholestasis'], organs=['liver', 'gallbladder', 'pancreas'])
c('Testicular torsion', D, RP, [
   S('SU30.3', 'Describe the anatomy (bell-clapper), presentation and emergency exploration with bilateral fixation in testicular torsion.')],
  ['Torsion of testis', 'Spermatic cord torsion'], organs=['testis'])
c('Epididymo-orchitis', D, RP, [
   S('SU30.3', 'Describe the causes by age (STI, urinary organisms, mumps), features and treatment of epididymo-orchitis.')],
  ['Epididymitis', 'Orchitis'], organs=['testis'])
