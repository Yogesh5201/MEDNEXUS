import { NextResponse } from 'next/server';

const BACKEND_URL = process.env.MEDNEXUS_AI_BACKEND_URL || 'http://127.0.0.1:8000';

const LOCAL_SLICE_FALLBACK = [
  {
    id: 'cranial-axial',
    title: 'Cranial Vault & Basal Ganglia (Axial)',
    plane: 'Axial (Transverse)',
    modality_example: 'Brain MRI T1/T2 & Non-Contrast Head CT',
    level_description:
      'Mid-cranial level passing through frontal lobes, lateral ventricles, thalamus, and occipital lobe.',
    clinical_focus:
      'Evaluates ventricular symmetry, midline shift, cortical sulci, and thalamic/basal ganglia integrity.',
    normalized_y: 0.92,
    landmarks: [
      { part_id: 'FMA61822', label: 'Cerebral hemispheres', system: 'nervous', region_note: 'Bilateral cortex & subcortical white matter' },
      { part_id: 'FMA258714', label: 'Thalamus', system: 'nervous', region_note: 'Paired deep gray matter relay nuclei' },
      { part_id: 'FMA78449', label: 'Lateral ventricle', system: 'nervous', region_note: 'CSF-filled symmetric cavities' },
    ],
  },
  {
    id: 'thorax-cardiac-axial',
    title: 'Mid-Thorax & Heart-Lung Mediastinum (Axial)',
    plane: 'Axial (Transverse)',
    modality_example: 'Chest CT (Lung & Mediastinal Windows)',
    level_description:
      'T5–T7 thoracic level intersecting sternum anteriorly, bilateral lung fields, heart chambers, and thoracic aorta.',
    clinical_focus:
      'Assesses cardiothoracic ratio, pericardial contour, bronchial tree, and pulmonary parenchymal aeration.',
    normalized_y: 0.73,
    landmarks: [
      { part_id: 'FMA7088', label: 'Heart', system: 'cardiovascular', region_note: 'Middle mediastinum anterior to descending aorta' },
      { part_id: 'FMA7195', label: 'Lung', system: 'respiratory', region_note: 'Paired pleural cavities flanking mediastinum' },
      { part_id: 'FMA7485', label: 'Sternum', system: 'skeletal', region_note: 'Anterior thoracic wall landmark' },
    ],
  },
  {
    id: 'upper-abdomen-axial',
    title: 'Upper Abdomen: Liver, Stomach & Kidneys (Axial)',
    plane: 'Axial (Transverse)',
    modality_example: 'Contrast-Enhanced Abdominal CT',
    level_description:
      'T12–L1 level traversing right/left hepatic lobes, stomach/pancreas, spleen, and bilateral renal hila.',
    clinical_focus:
      'Visualizes hepatobiliary contour, spleen size, pancreatic bed, adrenal glands, and renal cortex.',
    normalized_y: 0.61,
    landmarks: [
      { part_id: 'FMA7197', label: 'Liver', system: 'digestive', region_note: 'Right upper quadrant subdiaphragmatic parenchyma' },
      { part_id: 'FMA7198nsn', label: 'Pancreas', system: 'digestive', region_note: 'Retroperitoneal organ anterior to L1/aorta' },
      { part_id: 'FMA7196', label: 'Spleen', system: 'lymphatic', region_note: 'Left upper quadrant intraperitoneal organ' },
      { part_id: 'FMA7204', label: 'Kidney', system: 'urinary', region_note: 'Bilateral retroperitoneal T12–L3 fossae' },
    ],
  },
  {
    id: 'female-pelvis-sagittal',
    title: 'Female Lesser Pelvis & Uterovesical Plane (Sagittal / Axial)',
    plane: 'Mid-Sagittal & Axial',
    modality_example: 'Pelvic T2-Weighted MRI',
    level_description:
      'Shows anterior pubic symphysis, urinary bladder, anteverted uterus/cervix, vaginal canal, and posterior sacrum.',
    clinical_focus:
      'Demonstrates uterine zonal anatomy, bladder-uterine spatial relation, and pelvic floor alignment.',
    normalized_y: 0.49,
    landmarks: [
      { part_id: 'VH_F_body_of_uterus', label: 'Body of uterus', system: 'reproductive', region_note: 'Superior-posterior to urinary bladder dome' },
      { part_id: 'VH_F_fundus_of_urinary_bladder_dome', label: 'Urinary bladder — dome (Female)', system: 'urinary', region_note: 'Anterior retropubic pelvic compartment' },
      { part_id: 'VH_F_sacrum', label: 'Sacrum (Female)', system: 'skeletal', region_note: 'Posterior pelvic wall' },
    ],
  },
];

export async function GET() {
  try {
    const resp = await fetch(`${BACKEND_URL}/api/imaging/educational-atlases`, {
      cache: 'no-store',
    });
    if (resp.ok) {
      return NextResponse.json(await resp.json());
    }
  } catch {
    // Graceful local fallback when FastAPI daemon is not running
  }
  return NextResponse.json(LOCAL_SLICE_FALLBACK);
}
