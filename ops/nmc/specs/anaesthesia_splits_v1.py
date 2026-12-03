"""Anaesthesiology concept splits (owner go-ahead 2026-11-25 04:46 IST: "Do 1,2,3").
Adds specific concepts beside three broad ones, which stay as umbrella concepts with their existing bindings:
Regional anaesthesia -> Spinal anaesthesia, Epidural anaesthesia, Peripheral nerve blocks;
General anaesthetics -> Intravenous anaesthetic agents, Inhalational anaesthetic agents;
Airway management (basic, also PE/SU rows) -> Advanced airway management.
AS5.4 (printed 'ASS.4', overlay search alias) also binds to the existing Local anaesthetics identity.
Wordings are original AI drafts; not clinical approval or learner release."""
EXISTING = {'Local anaesthetics': 'C-79f23c83-7a13-4fb6-bca4-3bf235d45e8b'}
SUBJECT = 'anaesthesia'
SUBJECTS = ('anaesthesia', 'pharmacology')
SUBJECT_NAME = 'Anaesthesiology'
BATCH_KIND = 'concept batch'
VERSION = 'splits-v1'
BATCH_DATE = '20261125'
CONCEPT_TYPES = ('structure', 'function', 'disorder', 'clinical-finding', 'investigation',
                 'clinical-skill', 'intervention', 'field')
EVIDENCED_SUBJECTS_ONLY = True
SCOPE_CODES = ('AS5.1', 'AS5.2', 'AS5.3', 'AS5.5', 'AS5.6', 'ASS.4', 'AS4.1', 'PH3.1', 'AS11.5')
C = []
def c(label, kind, system, links, aliases=(), expected=(), organs=(), task=None):
    d = {'label': label, 'aliases': list(aliases), 'system': system, 'links': links, 'extraSubjects': list(expected),
         'conceptType': kind, 'umbrella': False, 'organs': list(organs)}
    if task: d['task'] = task
    C.append(d)
S = lambda code, text: (code, text)
IV, F = 'intervention', 'function'
NV, RS = 'nervous', 'respiratory'
c('Spinal anaesthesia', IV, NV, [
   S('AS5.1', 'Explain the indications, contraindications and principles of spinal (subarachnoid) anaesthesia and how the level of block is achieved.'),
   S('AS5.2', 'Relate the anatomy of the vertebral canal, subarachnoid space and spinal cord termination to the site and safety of spinal anaesthesia.')],
  ['Subarachnoid block', 'Spinal block', 'Intrathecal anaesthesia'])
c('Epidural anaesthesia', IV, NV, [
   S('AS5.1', 'Explain the indications and principles of epidural and combined spinal-epidural anaesthesia and analgesia, including labour analgesia.'),
   S('AS5.2', 'Relate the anatomy of the epidural space to the loss-of-resistance technique and the spread of epidural drugs.'),
   S('AS5.5', 'Describe the principles and steps of caudal epidural block in adults and children.')],
  ['Extradural anaesthesia', 'Combined spinal-epidural', 'Caudal block', 'Labour epidural'])
c('Peripheral nerve blocks', IV, NV, [
   S('AS5.3', 'Describe the principles and steps of peripheral nerve blocks, including the role of ultrasound or nerve stimulator guidance.'),
   S('AS5.6', 'Describe common blocks used in surgery, including brachial plexus blocks, their landmarks, indications and complications.')],
  ['Nerve block', 'Brachial plexus block', 'Plexus block'])
c('Local anaesthetics', IV, NV, [
   S('ASS.4', 'Describe the local anaesthetic drugs and adjuvants used in regional anaesthesia, their maximum safe doses and the recognition of systemic toxicity.')])
c('Intravenous anaesthetic agents', IV, NV, [
   S('AS4.1', 'Describe the pharmacology of intravenous induction agents (propofol, thiopentone, ketamine, etomidate, midazolam) and how their effects guide the choice of agent.'),
   S('PH3.1', 'Describe the types, pharmacokinetics, actions, uses and adverse effects of intravenous anaesthetic agents.')],
  ['IV induction agents', 'Intravenous induction agents', 'Total intravenous anaesthesia'], ['pharmacology'])
c('Inhalational anaesthetic agents', IV, NV, [
   S('AS4.1', 'Describe the pharmacology of inhalational agents (sevoflurane, isoflurane, desflurane, nitrous oxide), including MAC and blood-gas solubility.'),
   S('PH3.1', 'Describe the types, pharmacokinetics, actions, uses and adverse effects of inhalational anaesthetic agents.')],
  ['Volatile anaesthetics', 'Inhaled anaesthetics', 'Volatile agents'], ['pharmacology'])
c('Advanced airway management', IV, RS, [
   S('AS11.5', 'Explain the indications for advanced airway management and describe the steps of bag-valve-mask ventilation, endotracheal intubation and laryngeal mask airway insertion in a simulated setting.')],
  ['Endotracheal intubation', 'Tracheal intubation', 'Laryngeal mask airway', 'Definitive airway'])
