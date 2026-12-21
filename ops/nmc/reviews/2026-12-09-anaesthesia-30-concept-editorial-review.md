# Anaesthesia 30-concept editorial review

- Review date: 2026-12-09
- Scope: 30 submitted Anaesthesia-labelled entries supplied for editorial review.
- Status: proposal only; not a clinical approval, database mutation, concept-batch acceptance, or learner publication.
- Source limitation: only the 30 labels and their subject tags were supplied. The associated notes, questions, source rows, concept IDs, aliases, and current admin review records were not supplied with this review. Therefore, identity and granularity decisions below remain conditional on inspecting those records.

## Executive decision

Do not approve all 30 entries as 30 independent canonical concepts.

Recommended disposition:

- Retain 25 entries as canonical-concept candidates, subject to exact-identity matching against the existing registry. This includes three title/scope corrections and the TPN cross-subject correction.
- Hold 4 entries for source inspection or representation as subtopics/learning objectives rather than automatically creating independent concepts: Cannulas; Closed circuits; Sequence of nerve blockade; Ventilation targets.
- Convert 1 entry (Resuscitation guideline source) into a versioned guideline/source record, not a medical concept.

These counts describe editorial dispositions, not confirmed repository record counts. Existing concepts must be reused where identity matches. A title similarity alone is not sufficient evidence for a merge.

## Repository identity checks already performed

The repository contains existing canonical identities or structured records relevant to this review:

- `Local anaesthetics` — existing accepted identity `C-79f23c83-7a13-4fb6-bca4-3bf235d45e8b`, reused in the Anaesthesia concept-splits specification.
- `General anaesthetics` — existing concept identity in the small-clinical-concepts specification.
- `Mechanical ventilation` — existing Anaesthesia concept, linked to NMC objectives AS7.4 and AS11.6.
- `Vascular access` — existing Anaesthesia concept, linked to AS9.1 and AS9.2.
- `Airway management` and `Advanced airway management` — existing identities; advanced airway management was introduced in the Anaesthesia splits batch.
- `Neuromuscular transmission` — existing Physiology concept, relevant as a prerequisite for muscle-relaxant learning.
- Anaesthesia prerequisite links, misconceptions and recall prompts already exist, including content on malignant hyperthermia, local-anaesthetic systemic toxicity, suxamethonium-associated hyperkalaemia and airway management.

Consequences:
1. Do not create another canonical `Local anaesthetics`, `General anaesthetics`, `Mechanical ventilation`, `Vascular access` or `Airway management` identity.
2. Do not treat the supplied 30 labels as a request to create 30 new database records.
3. Match exact identity using existing IDs, aliases, concept definitions, source bindings and dependent content before proposing merge/split operations.
4. The Anaesthesia split batch and existing source records are not proof that the 30 submitted labels are already represented. Each label still needs an exact registry match.

## Item-by-item disposition

| # | Submitted label | Recommended disposition | Review note / condition |
|---:|---|---|---|
| 1 | Airway adjuncts | Retain as canonical candidate | Distinct airway-device knowledge may justify a concept. Inspect the existing NMC task and link it to Airway management; do not duplicate Advanced airway management. |
| 2 | Anaesthesia machine and workstation | Retain as canonical candidate | Equipment-system concept covering architecture, checks, alarms and functional safety. Check whether existing equipment concepts already cover the same scope. |
| 3 | Breathing circuits | Retain as canonical candidate / parent | Use as the parent for circuit architecture and classification. Keep device/system classifications as relationships or child concepts only when independently assessable. |
| 4 | Cannulas | HOLD — clarify identity | Ambiguous label. Inspect content to distinguish peripheral IV, central venous, arterial, nasal oxygen and other cannulas. Existing Vascular access identity already covers venous cannulation at a broader level. |
| 5 | Classification of local anaesthetics | Retain as child concept or learning objective | Reuse existing Local anaesthetics identity as the parent. Keep classification separate only if it has independently assessable content; do not create a duplicate overview identity. |
| 6 | Clinical applications of local anaesthetics | Retain as child concept or learning objective | Clinical indications, routes and procedure selection are distinct learning content. Link to Local anaesthetics and relevant regional-anaesthesia concepts. |
| 7 | Closed circuits | HOLD — likely subtopic/child | Initially represent under Breathing circuits and circuit classification. Promote to a canonical child only if the source material and assessment set justify independent retrieval and relationships. |
| 8 | Depolarising muscle relaxants | Retain as canonical candidate | Distinct drug-class pharmacology; link to neuromuscular transmission, General anaesthesia and monitoring/reversal. Verify whether a matching existing identity exists. |
| 9 | Endotracheal tube position | Retain as canonical candidate or procedural learning objective | Distinguish knowledge of placement/confirmation/malposition from the procedural competency of intubation. Link to Airway management and Advanced airway management. |
| 10 | Endotracheal tubes | Retain as canonical candidate / parent | Device family covering types, sizing, construction, selection and indications. Do not duplicate the broader Airway management concept. |
| 11 | Flowmeters | Retain as canonical candidate | Anaesthesia workstation component. Link to the machine/workstation and gas-supply safety concepts. |
| 12 | Gas cylinders | Retain as canonical candidate | Distinct gas-storage and supply-device concept. Include identification, contents, pressure, handling and safety only where source-supported. |
| 13 | Gas safety systems | Retain as canonical candidate, with scope boundaries | Distinguish machine-level fail-safe/alarms from pipeline and cylinder safety. Link shared safety principles rather than duplicating identical content. |
| 14 | Local anaesthetic dosage and toxicity | Retain as canonical candidate / child of Local anaesthetics | High-priority medication-safety content: dose calculation, patient factors, systemic toxicity recognition and management. Reuse existing Local anaesthetics identity as parent; verify whether a separate toxicity concept already exists. |
| 15 | Local anaesthetics (overview) | Reuse existing canonical identity | Existing Local anaesthetics identity is already present. Do not create a second overview node. Make this the parent/umbrella and avoid duplicating child content. |
| 16 | Malignant hyperthermia | Retain as canonical candidate or reuse existing mapped concept | Independent peri-anaesthetic emergency. Existing Anaesthesia misconceptions and recall prompts already cover it under General anaesthesia; inspect whether a canonical identity exists before creating one. |
| 17 | Mapleson (semi-closed) breathing systems | Rename; retain as child candidate | Use Mapleson breathing systems. Correct the classification: Mapleson systems are conventionally described as semi-open systems. Verify the teaching source and distinguish Mapleson A–F from circle-system configurations. |
| 18 | Mechanism of action of local anaesthetics | Retain as child concept or learning objective | Distinct pharmacodynamic content linked to the existing Local anaesthetics identity. Avoid duplicating the same mechanism in overview notes. |
| 19 | Muscle relaxants (overview) | Retain as parent candidate | Parent/overview for neuromuscular blocking agents. Avoid duplicating individual drug-class content. Link to existing Neuromuscular transmission. |
| 20 | Neuromuscular physiology | Reuse/link foundational concepts; scope check | Existing Physiology concept Neuromuscular transmission is relevant. Do not create a broad duplicate without checking whether the proposed content is physiology of the junction, skeletal muscle, or monitoring. |
| 21 | Non-depolarising muscle relaxants | Retain as canonical candidate | Distinct drug-class pharmacology linked to neuromuscular transmission, reversal and monitoring. Check exact identity before creation. |
| 22 | Pharmacokinetics of local anaesthetics | Retain as child concept or learning objective | Separate pharmacokinetic learning from mechanism. Link to Local anaesthetics; preserve drug-specific and patient-specific distinctions. |
| 23 | Pipelines | Retain as canonical candidate | Anaesthesia gas-delivery infrastructure concept. Distinguish pipeline distribution, terminal outlets and pressure/supply safety from cylinders and workstation systems. |
| 24 | Resuscitation guideline source (ACC/AHA 2025) | CONVERT to guideline/source record | Not a medical concept. Use a Guideline and GuidelineVersion with individual recommendations linked to relevant canonical concepts. Correct the formal source title as noted below. |
| 25 | Sequence of nerve blockade | HOLD — likely learning objective/subtopic | Initially place under mechanism of local anaesthetic action/differential nerve-fibre blockade. Promote only if it has independent source-backed content and assessment value. |
| 26 | Signs of adequate reversal | Rename and broaden | Prefer Neuromuscular blockade monitoring and recovery. Include quantitative monitoring, train-of-four interpretation, recovery criteria, reversal-agent choice and residual blockade. Avoid implying clinical signs alone establish adequate recovery. |
| 27 | Special endotracheal tubes | Retain as child candidate | Child of Endotracheal tubes if the supplied material covers independently assessable specialised devices and indications. Otherwise keep as a subtopic. |
| 28 | Total parenteral nutrition | Retain canonical identity; correct subject mapping | Do not remove the Anaesthesia mapping if perioperative relevance exists. Primary classification belongs to clinical nutrition; map to critical care, surgery and perioperative medicine as supported. |
| 29 | Vaporisers | Retain as canonical candidate | Anaesthesia equipment concept covering types, principles, operation and safety. Link to workstation and inhalational anaesthetic agents. |
| 30 | Ventilation targets | HOLD — narrow context | Prefer Intraoperative mechanical ventilation: targets and monitoring only if the source is intraoperative. Separate adult, paediatric, neonatal, ARDS and ICU contexts rather than combining incompatible targets. Reuse existing Mechanical ventilation identity. |

## Recommended graph structure

This is a relationship proposal, not an instruction to create every listed heading as a canonical record.

### Local anaesthetics
- Reuse existing Local anaesthetics identity.
- Classification.
- Mechanism of action (with sequence of nerve blockade initially as a learning objective/subtopic).
- Pharmacokinetics.
- Clinical applications.
- Dosage and systemic toxicity.

### Neuromuscular blockade
- Reuse/link Neuromuscular transmission.
- Muscle relaxants overview.
  - Depolarising muscle relaxants.
  - Non-depolarising muscle relaxants.
- Neuromuscular blockade monitoring and recovery.

### Anaesthesia breathing systems
- Breathing circuits.
  - Circuit classification.
  - Mapleson breathing systems.
  - Circle systems and closed/semi-closed configurations.
- Closed circuits should remain a subtopic until independent content is demonstrated.

### Airway management
- Reuse existing Airway management.
- Airway adjuncts.
- Endotracheal tubes.
  - Special endotracheal tubes.
  - Endotracheal tube placement and confirmation.
- Reuse existing Advanced airway management for the procedural-skill layer.
- Cannulas only after device-category clarification; reuse Vascular access where the content concerns vascular cannulation.

### Anaesthesia machine and gas delivery
- Anaesthesia machine and workstation.
- Gas cylinders.
- Pipeline systems.
- Flowmeters.
- Gas safety systems.
- Vaporisers.
- Link to inhalational anaesthetic agents and Patient safety in anaesthesia.

### Other clinical concepts
- Malignant hyperthermia — independent emergency concept, or link to an existing identity if present.
- Intraoperative mechanical ventilation — map to existing Mechanical ventilation, with a context-specific learning objective.
- Total parenteral nutrition — canonical clinical nutrition concept with cross-subject mappings.

## Guideline source correction

The formal title of the relevant AHA publication is:

**2025 American Heart Association Guidelines for Cardiopulmonary Resuscitation and Emergency Cardiovascular Care.**

Do not label it as an ACC/AHA joint guideline unless the exact cited publication is in fact jointly issued by those organisations. Model it as:

`Guideline → GuidelineVersion → Recommendation → Evidence/Claims → Medical concepts`

Store issuing organisation, jurisdiction, publication date, version, recommendation strength, evidence certainty, population/context and supersession status when available. Keep Indian recommendations distinguishable from US/international recommendations.

## Clinical safety and evidence checks

- For neuromuscular recovery, do not teach that bedside clinical signs alone exclude residual blockade. The concept should cover quantitative neuromuscular monitoring and context-appropriate recovery criteria, with guideline/version provenance.
- For Mapleson systems, correct the semi-closed label only after checking the underlying source material; do not silently rewrite source-bound text.
- For local anaesthetic toxicity, all doses, maximum-dose limits and treatment details require drug-specific and current source verification.
- For ventilation targets, each numerical target must carry population, clinical setting, measurement context and source/version.
- For malignant hyperthermia, treatment claims must be tied to current authoritative guidance and versioned.

## Required workflow before any production mutation

1. Retrieve all 30 records with their stable concept IDs, aliases, definitions, subject mappings, notes, linked questions and source rows.
2. Exact-match each record against the accepted canonical registry; reuse existing IDs when identity matches.
3. Inspect content and assessment evidence to decide canonical concept versus subtopic versus learning objective versus procedural competency.
4. Check graph relationships for cycles, contradictory parentage, duplicate aliases and orphaned questions.
5. Verify clinical claims against authoritative sources and attach provenance.
6. Prepare a machine-readable change set with before/after values and explicit operations (reuse, rename, reclassify, link, hold, convert).
7. Run deterministic schema, referential-integrity and duplicate checks.
8. Keep all changes in draft/review state. Do not accept a batch or publish to learners until the required human review and approval gates pass.

## Explicit non-actions

This proposal does not:
- create, delete, merge or split canonical concept records;
- change any existing stable concept ID;
- accept a concept batch;
- mark clinical review complete;
- mark rights cleared;
- publish content to learners.

The next safe implementation step is a read-only export of the exact 30 records and their dependencies, followed by a source-grounded, ID-preserving change set.
