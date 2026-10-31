# Appendix G: Clinical Dental Domain Glossary & Reference
**Pulse Dental Practice Management System (`mydigitalclinic.net` Reconstructed Baseline)**
**Project Scope**: UI Upgrade Planning & Modernization Documentation
**Status**: Authoritative Verified Baseline

---

## 1. Overview & Clinical Context

In a dental practice management system (PMS) like Pulse PMS, UI components directly represent medical records, surgical workflows, and diagnostic charting. Engineers and UI designers modernizing the interface must understand the underlying dental terminology, anatomy, notation systems, and clinical workflows to ensure accurate component architecture and accessible labels.

---

## 2. Odontogram & Dental Anatomy Concepts

### 2.1 Odontogram (Dental Chart)
An interactive graphical or schematic representation of a patient's dentition (teeth). Dentists use the odontogram to record present teeth, diagnosed pathologies (e.g., carious lesions, fractures), missing teeth, and historical or planned treatments (e.g., restorations, endodontic therapy, implants).
- **Workspace Reference**: `cleaned-pages/dental_consultation.html:96-160`, `cleaned-partials/dc_section1.html:96-640`.
- **UI Requirement**: The odontogram must visually differentiate quadrants, support instant single-tooth and multi-tooth selection, render clinical condition overlays, and remain 100% accessible to keyboard navigation and screen readers.

### 2.2 Permanent (Adult) vs. Deciduous (Pediatric / Primary) Dentition
- **Permanent Dentition**: Comprises **32 teeth** in a full adult dentition: 8 incisors, 4 canines, 8 premolars, and 12 molars (including third molars / wisdom teeth).
- **Deciduous (Primary) Dentition**: Comprises **20 teeth** in a child's dentition: 8 incisors, 4 canines, and 8 primary molars. Premolars and third molars do not exist in primary dentition.
- **Combined / Mixed Dentition**: The transitional stage (typically ages 6 to 12) where both primary and permanent teeth coexist in the dental arch.
- **Workspace Reference**: `cleaned-partials/dc_section1.html:251-360` renders the pediatric dental arch, while lines 379–640 support combined mixed dentition charting.

### 2.3 Anatomical Tooth Surfaces
Teeth possess five anatomical surfaces used to locate fillings, cavities, and restorations:
1. **Mesial (M)**: The surface facing toward the midline of the dental arch (front center).
2. **Distal (D)**: The surface facing away from the midline (toward the back of the mouth).
3. **Occlusal (O)**: The chewing or biting surface of posterior teeth (premolars and molars); termed **Incisal (I)** on anterior teeth (incisors and canines).
4. **Buccal (B) / Facial (F)**: The surface facing outward toward the cheeks or lips (also termed **Labial** for front teeth).
5. **Lingual (L) / Palatal (P)**: The inner surface facing toward the tongue (mandible / lower arch) or hard palate (maxilla / upper arch).

---

## 3. Tooth Numbering Systems

### 3.1 FDI World Dental Federation Notation (ISO 3950)
The standard international two-digit numbering system adopted by the World Health Organization (WHO) and widely utilized in Indian clinical dental practice (including Pulse PMS).

$$\text{Format: } [\text{Quadrant Digit}][\text{Tooth Position Digit}]$$

#### Quadrant Designation:
- **Quadrant 1**: Maxillary Right (Upper Right, patient's perspective)
- **Quadrant 2**: Maxillary Left (Upper Left, patient's perspective)
- **Quadrant 3**: Mandibular Left (Lower Left, patient's perspective)
- **Quadrant 4**: Mandibular Right (Lower Right, patient's perspective)

*(For pediatric dentition, quadrants are numbered 5 through 8: 5 = Upper Right, 6 = Upper Left, 7 = Lower Left, 8 = Lower Right).*

#### Tooth Position Designation (1 to 8 from Midline to Back):
- `1`: Central Incisor
- `2`: Lateral Incisor
- `3`: Canine (Cuspid)
- `4`: First Premolar (Bicuspid)
- `5`: Second Premolar
- `6`: First Molar ("6-year molar")
- `7`: Second Molar ("12-year molar")
- `8`: Third Molar (Wisdom tooth)

#### Representative FDI Codes:
- `Tooth 11`: Upper Right Central Incisor
- `Tooth 18`: Upper Right Third Molar (Wisdom tooth)
- `Tooth 21`: Upper Left Central Incisor
- `Tooth 36`: Lower Left First Molar
- `Tooth 48`: Lower Right Third Molar
- `Tooth 51`: Pediatric Upper Right Central Incisor
- `Tooth 85`: Pediatric Lower Right Second Molar

### 3.2 Universal Numbering System (American Dental Association - ADA)
Commonly used in the United States:
- Permanent teeth are numbered consecutively from **1 to 32**, starting with the patient's upper right third molar (`#1`), moving across to the upper left third molar (`#16`), dropping down to the lower left third molar (`#17`), and ending at the lower right third molar (`#32`).
- Primary teeth are designated by capital letters **A through T**.

---

## 4. Dental Pathologies, Conditions & Charting Tokens

In Pulse PMS, clinical conditions are recorded via the condition selector (`dc_section1.html:4-28`) and mapped to dedicated SVG filters and CSS tokens:

| Clinical Condition | Clinical Definition & Significance | Target CSS Token | Color Code | Accessibility Pattern |
|---|---|---|---|---|
| **Healthy Enamel** | Intact, sound natural tooth structure free of clinical pathology. | `--ui-color-dental-enamel` | `#FFFFFF` | Clear outline, neutral background. |
| **Caries (Tooth Decay)** | Infectious bacterial demineralization of enamel and dentin requiring restorative filling or excavation. | `--ui-color-dental-caries` | `#DC2626` (Red) | High-contrast crimson fill paired with crosshatch pattern and `aria-label="Caries"`. |
| **Restoration (Filling)** | Existing composite resin, dental amalgam, glass ionomer, or ceramic restoration. | `--ui-color-dental-restoration` | `#0284C7` (Sky Blue) | Cyan-blue fill paired with stippled pattern and `aria-label="Restoration"`. |
| **Root Canal Treatment (RCT)** | Endodontic therapy where necrotic pulp tissue is extirpated and root canals are obturated with gutta-percha. | `--ui-color-dental-rct` | `#7C3AED` (Purple) | Royal purple fill paired with vertical root line glyph and `aria-label="Root Canal"`. |
| **Crown (Prosthesis)** | Full-coverage prosthetic restoration (PFM, zirconia, lithium disilicate) covering damaged coronal structure. | `--ui-color-dental-crown` | `#D97706` (Amber) | Deep amber fill paired with solid crown border and `aria-label="Crown"`. |
| **Missing / Extracted** | Congenitally absent or surgically extracted tooth. | `--ui-color-dental-extraction` | `#475569` (Slate) | Slate grey with diagonal cross-out line (`\`) and `aria-label="Missing"`. |
| **Dental Implant** | Biocompatible titanium or zirconia fixture surgically osseointegrated into alveolar bone to support a crown. | `--ui-color-dental-implant` | `#0B6466` (Teal) | Clinical teal fill with screw-thread vector icon and `aria-label="Implant"`. |
| **Bleeding on Probing (BOP)** | Key clinical diagnostic sign of active periodontal pocket inflammation and gingivitis. | `--ui-color-dental-bleeding` | `#EF4444` (Coral Red) | Red dot marker adjacent to gingival margin. |
| **Dental Calculus (Tartar)** | Calcified bacterial plaque deposit requiring ultrasonic scaling and root planing. | `--ui-color-dental-calculus` | `#D97706` (Amber) | Amber crescent along cervical margin. |

---

## 5. Clinical Workflows & Administrative Terminology

### 5.1 Laboratory Orders & Prosthetics
- **Lab Work Order**: A formal technical prescription sent to an external commercial dental laboratory (e.g., DentCare, Vasan Dental Lab) requesting fabrication of custom prosthetics.
- **VITA Classical Shade Guide**: International standard visual color scale used to match artificial restorations to natural teeth. Divided into four hue groups:
  - `A`: Reddish-brownish (A1, A2, A3, A3.5, A4) — most common natural tooth shades.
  - `B`: Reddish-yellowish (B1, B2, B3, B4).
  - `C`: Greyish (C1, C2, C3, C4).
  - `D`: Reddish-grey (D2, D3, D4).
- **Impression / Scan**: Physical silicone/alginate dental impression or intraoral 3D digital scan file dispatched to the lab partner.
- **Workspace Reference**: `cleaned-pages/lab.html`, `cleaned-partials/lab_divlaborder.html:85`.

### 5.2 Patient Vitals & Medical Flags
- **Blood Pressure (BP)**: Systolic over diastolic pressure in mmHg (e.g. `120/80 mmHg`). Critical in oral surgery to prevent intraoperative hypertensive crises.
- **Pulse Rate**: Resting heart rate in beats per minute (BPM).
- **Medical Contraindications**: Health conditions that mandate caution or prophylaxis:
  - *Penicillin / Amoxicillin Allergy*: Requires alternative antibiotics (Clindamycin, Azithromycin).
  - *Diabetes Mellitus*: Delayed wound healing; increased risk of post-extraction periodontal infection.
  - *Hypertension / Cardiac Disease*: Precludes high-concentration epinephrine in local anesthetic (Lignocaine 2% with Adrenaline 1:80,000).
  - *Bleeding Disorders / Anticoagulants*: Increased risk of prolonged post-operative hemorrhage.
- **Workspace Reference**: `cleaned-partials/pd_MedicalCondition.html:4-23`, `dental_consultation.html:2118`.

### 5.3 Treatment Estimates & Financial Ledgers
- **Treatment Estimate**: An itemized cost breakdown of planned dental procedures presented to the patient before commencement of clinical work.
- **Procedure Fee Schedule**: Standard clinic master catalog mapping procedure codes (e.g., Tooth Scaling, Class II Composite, Anterior RCT, Zirconia Crown) to base fees.
- **Ledger Items**: Invoices (debits), Payments (credits), Discounts, and Outstanding Balances.
- **Payment Modes**: Cash, Credit/Debit Card, UPI (Google Pay, PhonePe, Paytm), and Dental Insurance.
- **Workspace Reference**: `cleaned-pages/patient_detail.html:1988`, `cleaned-partials/pd_billingDetail.html:1-129`.

### 5.4 Prescription Formulary & Dosage Codes
Standard Latin and shorthand notation used in dental prescriptions:
- `1-0-1`: Take 1 dose in the morning, 0 in the afternoon, 1 at night.
- `1-1-1`: Take 1 dose three times daily (TID / every 8 hours).
- `1-0-0`: Take 1 dose in the morning only (OD).
- `Stat`: Immediately / single emergency loading dose.
- `PRN / SOS`: As needed for pain (e.g. Paracetamol / Aceclofenac).
- `AC / PC`: Before food (Ante Cibum) / After food (Post Cibum).
- **Workspace Reference**: `cleaned-partials/dc_section6.html:42-65`.
