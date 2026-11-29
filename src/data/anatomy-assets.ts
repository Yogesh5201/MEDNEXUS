import type { OpenSourceAssetRecord } from '@/types/anatomy';

/**
 * Verified open-source anatomical asset and biomedical dataset registry.
 */
export const OPEN_SOURCE_ANATOMY_ASSETS: OpenSourceAssetRecord[] = [
  {
    id: 'bodyparts3d-layered',
    name: 'BodyParts3D (DBCLS) via Layered Human Anatomy (niuxito/human-body)',
    category: '3d-anatomy',
    license: 'CC BY-SA 4.0 (adapted from BodyParts3D CC BY-SA 2.1 Japan)',
    commercialUseAllowed: true,
    shareAlikeRequired: true,
    attributionRequired:
      'BodyParts3D, (c) The Database Center for Life Science (DBCLS), adapted via Alexis Parron (niuxito/human-body) under CC BY-SA 4.0.',
    assetFormat: 'Meshopt-compressed binary glTF (.glb), 11 per-system files (934 meshes)',
    completenessNotes:
      'Integrated in Anatomy Studio and Pain Intelligence alongside NIH HuBMAP HRA datasets for 573 concepts and 1,065 selectable meshes across 11 systems. Known omitted structures (bulbourethral glands, vulva, mammary glands, thyroid/parathyroid, tonsils, lymphatic vessels, peripheral nerves) are documented honestly rather than fabricated.',
    integrationStatus: 'integrated',
    url: 'https://github.com/niuxito/human-body',
  },
  {
    id: 'hubmap-hra',
    name: 'NIH HuBMAP Human Reference Atlas (3D Reference Organs)',
    category: '3d-anatomy',
    license: 'CC BY 4.0',
    commercialUseAllowed: true,
    shareAlikeRequired: false,
    attributionRequired:
      'NIH HuBMAP Human Reference Atlas (HRA) 3D Reference Organs (VH_Female v1.2, VH_Male v1.2, NIH_Lymph_Node v1.2).',
    assetFormat: 'Binary glTF (.glb)',
    completenessNotes:
      'Integrated for dual-sex anatomy: female pelvic skeleton (14 bones), lossless female reproductive system (42 meshes), female urinary bladder, male and female C1–S5 spinal cord segments, and representative bilateral lymph node stations.',
    integrationStatus: 'integrated',
    url: 'https://github.com/hubmapconsortium/hra-3d-reference-organs',
  },
  {
    id: 'z-anatomy',
    name: 'Z-Anatomy',
    category: '3d-anatomy',
    license: 'CC BY-SA 4.0 (3D models/data); helper Blender add-ons GPL-3.0',
    commercialUseAllowed: true,
    shareAlikeRequired: true,
    attributionRequired:
      'Credit Z-Anatomy project (Gauthier Kervyn, Marcin Zielinski, and upstream sources such as BodyParts3D / Wikipedia).',
    assetFormat: 'Blender (.blend) convertible to glTF/GLB',
    completenessNotes:
      'Evaluated for future expansion (peripheral nerves, spinal cord, thyroid, and detailed muscular attachments).',
    integrationStatus: 'reference-evaluated',
    url: 'https://github.com/Z-Anatomy/Models-of-human-anatomy',
  },
  {
    id: 'fma-ontology',
    name: 'Foundational Model of Anatomy (FMA)',
    category: 'ontology',
    license: 'CC BY 4.0',
    commercialUseAllowed: true,
    shareAlikeRequired: false,
    attributionRequired:
      'Attribute Structural Informatics Group, University of Washington School of Medicine.',
    assetFormat: 'OWL / RDF / OBO ontology',
    completenessNotes:
      'Reference structural anatomy ontology; FMA identifiers are preserved on integrated BodyParts3D meshes.',
    integrationStatus: 'reference-evaluated',
    url: 'https://si.washington.edu/projects/fma',
  },
  {
    id: 'openstax-ap',
    name: 'OpenStax Anatomy and Physiology',
    category: 'textbook',
    license: 'CC BY 4.0 (legacy editions) / CC BY-NC-SA 4.0 (updated editions — non-commercial)',
    commercialUseAllowed: false,
    shareAlikeRequired: true,
    attributionRequired:
      'Attribute OpenStax (Rice University). Verify edition-specific license before any commercial redistribution.',
    assetFormat: 'HTML / CNXML / PDF',
    completenessNotes:
      'Peer-reviewed undergraduate anatomy & physiology curriculum. Newer versions carry NC restriction, so commercial builds must exclude NC editions.',
    integrationStatus: 'reference-evaluated',
    url: 'https://openstax.org/details/books/anatomy-and-physiology-2e',
  },
  {
    id: 'human-cell-atlas',
    name: 'Human Cell Atlas (HCA) Data Portal',
    category: 'molecular-cellular',
    license: 'CC BY-NC-ND 4.0 (portal docs) + per-dataset Data Use Agreements',
    commercialUseAllowed: false,
    shareAlikeRequired: false,
    attributionRequired:
      'Attribute Human Cell Atlas contributors and check dataset-specific DUA terms.',
    assetFormat: 'H5AD / Loom / JSON metadata',
    completenessNotes:
      'Single-cell reference maps across human tissues. Planned for tissue-to-cell hierarchy expansion.',
    integrationStatus: 'reference-evaluated',
    url: 'https://data.humancellatlas.org/',
  },
  {
    id: 'uniprot',
    name: 'UniProt (UniProtKB / UniRef)',
    category: 'molecular-cellular',
    license: 'CC BY 4.0',
    commercialUseAllowed: true,
    shareAlikeRequired: false,
    attributionRequired: 'Attribute the UniProt Consortium.',
    assetFormat: 'JSON / REST / FASTA / XML',
    completenessNotes:
      'Comprehensive human protein sequence and functional annotation dataset referenced in molecular hierarchy panels.',
    integrationStatus: 'reference-evaluated',
    url: 'https://www.uniprot.org/',
  },
  {
    id: 'reactome',
    name: 'Reactome Pathway Knowledgebase',
    category: 'molecular-cellular',
    license: 'CC BY 4.0',
    commercialUseAllowed: true,
    shareAlikeRequired: false,
    attributionRequired:
      'Attribute the Reactome Consortium (EMBL-EBI, OICR, NYU Langone).',
    assetFormat: 'BioPAX / SBML / JSON',
    completenessNotes:
      'Curated peer-reviewed human biological pathways and molecular reactions.',
    integrationStatus: 'reference-evaluated',
    url: 'https://reactome.org/',
  },
];
