import type {
  AnatomySystem,
  BiologicalHierarchyProfile,
} from '@/types/anatomy';

/**
 * Multi-scale biological hierarchy profiles (Tissue -> Cell -> Molecular)
 * grounded in canonical human histology, UniProt, and Reactome references.
 */
export const HIERARCHY_BY_STRUCTURE_ID: Record<
  string,
  BiologicalHierarchyProfile
> = {
  'cardiovascular.heart': {
    tissues: [
      {
        name: 'Cardiac Muscle Tissue (Myocardium)',
        category: 'Striated involuntary muscle',
        simpleExplanation:
          'Specialized muscle fibers joined by intercalated discs that squeeze together in rhythm.',
        histologyNotes:
          'Branched striated myocytes connected by gap junctions and desmosomes within an extracellular collagen matrix.',
      },
      {
        name: 'Endocardium & Epicardium',
        category: 'Endothelial & serous lining',
        simpleExplanation:
          'Smooth inner and outer protective layers that keep blood flowing smoothly.',
        histologyNotes:
          'Simple squamous endothelium resting on subendocardial connective tissue housing Purkinje fibers.',
      },
    ],
    cells: [
      {
        name: 'Cardiomyocyte',
        role: 'Force generation & contraction',
        simpleExplanation:
          'Heart muscle cells packed with mitochondria that contract continuously without tiring.',
      },
      {
        name: 'Sinoatrial Pacemaker Cell',
        role: 'Electrical impulse generation',
        simpleExplanation:
          'Natural pacemaker cells that set the timing of every heartbeat.',
      },
    ],
    molecules: [
      {
        name: 'Cardiac Troponin I & T (TNNI3 / TNNT2)',
        category: 'protein',
        function: 'Calcium-sensitive regulatory proteins controlling actin-myosin contraction.',
        referenceSource: 'UniProt: P19429',
      },
      {
        name: 'Beta-Myosin Heavy Chain (MYH7)',
        category: 'protein',
        function: 'Motor protein driving sarcomere shortening during ventricular systole.',
        referenceSource: 'UniProt: P12883',
      },
      {
        name: 'HCN4 Pacemaker Channel',
        category: 'channel',
        function: 'Mediates funny current (If) for spontaneous cardiac depolarization.',
        referenceSource: 'Reactome: R-HSA-5576891',
      },
    ],
  },
  'nervous.brain': {
    tissues: [
      {
        name: 'Gray Matter & White Matter',
        category: 'Central nervous tissue',
        simpleExplanation:
          'Gray matter processes thoughts and signals; white matter acts like insulated cables connecting brain regions.',
        histologyNotes:
          'Six-layered neocortex (gray matter) rich in neuronal somata and synapses; myelinated axonal tracts in white matter.',
      },
    ],
    cells: [
      {
        name: 'Pyramidal Neuron',
        role: 'Excitatory signal integration',
        simpleExplanation:
          'Branching nerve cells that transmit electrical and chemical messages across networks.',
      },
      {
        name: 'Astrocyte & Oligodendrocyte',
        role: 'Support, blood-brain barrier & myelination',
        simpleExplanation:
          'Helper glial cells that nourish neurons, regulate ions, and wrap nerve fibers in protective myelin.',
      },
    ],
    molecules: [
      {
        name: 'AMPA & NMDA Glutamate Receptors',
        category: 'receptor',
        function: 'Mediate fast excitatory synaptic transmission and synaptic plasticity.',
        referenceSource: 'Reactome: R-HSA-112314',
      },
      {
        name: 'Myelin Basic Protein (MBP)',
        category: 'protein',
        function: 'Maintains compact myelin sheath structure for rapid saltatory conduction.',
        referenceSource: 'UniProt: P02686',
      },
    ],
  },
  'respiratory.lungs-right': {
    tissues: [
      {
        name: 'Alveolar Respiratory Epithelium',
        category: 'Thin gas-exchange epithelium',
        simpleExplanation:
          'Microscopic air-sac walls thinner than a sheet of paper where oxygen enters the blood.',
        histologyNotes:
          'Single-cell-thick alveolar wall fused with capillary basement membrane forming the blood-air barrier.',
      },
    ],
    cells: [
      {
        name: 'Type I Pneumocyte',
        role: 'Gas diffusion surface',
        simpleExplanation:
          'Ultra-flat cells lining ~95% of lung air sacs so oxygen passes easily.',
      },
      {
        name: 'Type II Pneumocyte',
        role: 'Surfactant secretion & repair',
        simpleExplanation:
          'Cells that make a soapy fluid (surfactant) keeping air sacs from collapsing.',
      },
    ],
    molecules: [
      {
        name: 'Pulmonary Surfactant Protein B (SFTPB)',
        category: 'protein',
        function: 'Reduces alveolar surface tension at the air-liquid interface.',
        referenceSource: 'UniProt: P07988',
      },
      {
        name: 'Hemoglobin (HBA1 / HBB)',
        category: 'protein',
        function: 'Reversibly binds oxygen in alveolar capillaries for systemic transport.',
        referenceSource: 'Reactome: R-HSA-1247673',
      },
    ],
  },
  'respiratory.lungs-left': {
    tissues: [
      {
        name: 'Alveolar Respiratory Epithelium',
        category: 'Thin gas-exchange epithelium',
        simpleExplanation:
          'Microscopic air-sac walls where inhaled oxygen crosses into red blood cells.',
        histologyNotes:
          'Simple squamous alveolar lining closely apposed to pulmonary capillary endothelium.',
      },
    ],
    cells: [
      {
        name: 'Type I & Type II Pneumocytes',
        role: 'Gas diffusion and surfactant secretion',
        simpleExplanation:
          'Specialized lung lining cells that transfer oxygen and prevent air sacs from sticking shut.',
      },
      {
        name: 'Alveolar Macrophage',
        role: 'Innate immune clearance',
        simpleExplanation:
          'Scavenger immune cells that clear inhaled dust and microbes.',
      },
    ],
    molecules: [
      {
        name: 'Pulmonary Surfactant Protein C (SFTPC)',
        category: 'protein',
        function: 'Stabilizes phospholipid monolayer during respiratory cycles.',
        referenceSource: 'UniProt: P11686',
      },
      {
        name: 'Carbonic Anhydrase II (CA2)',
        category: 'enzyme',
        function: 'Catalyzes reversible CO2 hydration to support gas exchange.',
        referenceSource: 'UniProt: P00918',
      },
    ],
  },
  'digestive.liver': {
    tissues: [
      {
        name: 'Hepatic Lobule Parenchyma',
        category: 'Metabolic glandular epithelium',
        simpleExplanation:
          'Hexagonal plates of liver cells bathed by nutrient-rich blood from the digestive tract.',
        histologyNotes:
          'Hepatocyte cords radiating from central veins, separated by fenestrated hepatic sinusoids.',
      },
    ],
    cells: [
      {
        name: 'Hepatocyte',
        role: 'Metabolism, detoxification & bile synthesis',
        simpleExplanation:
          'Workhorse liver cells that process nutrients, clear toxins, and make blood proteins.',
      },
      {
        name: 'Kupffer Cell',
        role: 'Sinusoidal immune surveillance',
        simpleExplanation:
          'Resident immune cells that filter bacteria and old blood components.',
      },
    ],
    molecules: [
      {
        name: 'Cytochrome P450 3A4 (CYP3A4)',
        category: 'enzyme',
        function: 'Oxidizes endogenous substrates and xenobiotics during hepatic metabolism.',
        referenceSource: 'UniProt: P08684',
      },
      {
        name: 'Serum Albumin (ALB)',
        category: 'protein',
        function: 'Maintains plasma oncotic pressure and transports fatty acids and hormones.',
        referenceSource: 'UniProt: P02768',
      },
    ],
  },
  'urinary.kidneys': {
    tissues: [
      {
        name: 'Renal Cortex & Medullary Tubules',
        category: 'Filtration & transport epithelium',
        simpleExplanation:
          'Millions of tiny filtering units (nephrons) that clean blood and balance body water.',
        histologyNotes:
          'Renal corpuscles (glomerulus + Bowman capsule) continuous with proximal/distal convoluted tubules.',
      },
    ],
    cells: [
      {
        name: 'Podocyte',
        role: 'Glomerular filtration barrier',
        simpleExplanation:
          'Star-shaped cells whose interlocking feet hold back large proteins while letting waste pass.',
      },
      {
        name: 'Renal Tubular Epithelial Cell',
        role: 'Selective reabsorption & secretion',
        simpleExplanation:
          'Cells that reclaim water, sugar, and salts your body still needs.',
      },
    ],
    molecules: [
      {
        name: 'Aquaporin-2 (AQP2)',
        category: 'channel',
        function: 'Vasopressin-regulated water channel in collecting duct principal cells.',
        referenceSource: 'UniProt: P41181',
      },
      {
        name: 'Renin (REN)',
        category: 'enzyme',
        function: 'Initiates the renin-angiotensin system regulating arterial blood pressure.',
        referenceSource: 'Reactome: R-HSA-2022377',
      },
    ],
  },
};

export const HIERARCHY_BY_SYSTEM: Record<
  AnatomySystem,
  BiologicalHierarchyProfile
> = {
  skeletal: {
    tissues: [
      {
        name: 'Compact & Trabecular Bone Tissue',
        category: 'Mineralized connective tissue',
        simpleExplanation:
          'Dense outer bone shell paired with a lightweight honeycomb inner lattice.',
        histologyNotes:
          'Concentric osteons (Haversian systems) in cortical bone; branching trabeculae in cancellous bone.',
      },
    ],
    cells: [
      {
        name: 'Osteocyte & Osteoblast',
        role: 'Bone maintenance and matrix formation',
        simpleExplanation:
          'Living bone cells that sense mechanical load and rebuild bone tissue continuously.',
      },
      {
        name: 'Osteoclast',
        role: 'Controlled bone remodeling',
        simpleExplanation:
          'Multinucleated cells that dissolve old bone so fresh bone can replace it.',
      },
    ],
    molecules: [
      {
        name: 'Type I Collagen (COL1A1 / COL1A2)',
        category: 'protein',
        function: 'Provides tensile strength and flexible scaffold for mineralization.',
        referenceSource: 'UniProt: P02452',
      },
      {
        name: 'Hydroxyapatite [Ca10(PO4)6(OH)2]',
        category: 'mineral',
        function: 'Calcium-phosphate crystal lattice providing compressive rigidity.',
      },
    ],
  },
  muscular: {
    tissues: [
      {
        name: 'Skeletal Striated Muscle Tissue',
        category: 'Contractile tissue',
        simpleExplanation:
          'Bundles of parallel muscle fibers wrapped in connective sheaths that pull on tendons.',
        histologyNotes:
          'Multinucleated syncytial myofibers organized into sarcomeres and wrapped by endomysium/perimysium.',
      },
    ],
    cells: [
      {
        name: 'Skeletal Myofiber & Satellite Cell',
        role: 'Voluntary contraction and repair',
        simpleExplanation:
          'Long muscle cells that shorten on nerve command, with stem cells nearby for repair.',
      },
    ],
    molecules: [
      {
        name: 'Actin & Myosin II (ACTA1 / MYH1)',
        category: 'protein',
        function: 'Sliding filament motor complex generating mechanical force from ATP.',
        referenceSource: 'Reactome: R-HSA-397014',
      },
      {
        name: 'Dystrophin (DMD)',
        category: 'protein',
        function: 'Anchors intracellular actin cytoskeleton to the extracellular matrix.',
        referenceSource: 'UniProt: P11532',
      },
    ],
  },
  nervous: {
    tissues: [
      {
        name: 'Central & Peripheral Nervous Tissue',
        category: 'Excitable signaling tissue',
        simpleExplanation:
          'Networks of nerve fibers and support cells carrying rapid electrical signals.',
        histologyNotes:
          'Neuronal somata, dendrites, axons, and glial ensheathment (oligodendrocytes or Schwann cells).',
      },
    ],
    cells: [
      {
        name: 'Neuron',
        role: 'Action potential propagation & synaptic signaling',
        simpleExplanation:
          'Electrically active messenger cells carrying information across the body.',
      },
      {
        name: 'Schwann Cell / Glia',
        role: 'Myelination & metabolic support',
        simpleExplanation:
          'Wrap nerve fibers in insulation so signals travel at high speed.',
      },
    ],
    molecules: [
      {
        name: 'Voltage-Gated Sodium Channel (SCN1A)',
        category: 'channel',
        function: 'Initiates rapid depolarization phase of neuronal action potentials.',
        referenceSource: 'UniProt: P35498',
      },
      {
        name: 'Acetylcholine & GABA Pathways',
        category: 'pathway',
        function: 'Balance excitatory neuromuscular and inhibitory neural signaling.',
        referenceSource: 'Reactome: R-HSA-112315',
      },
    ],
  },
  cardiovascular: {
    tissues: [
      {
        name: 'Vascular Endothelium & Tunica Media',
        category: 'Layered vessel wall',
        simpleExplanation:
          'Smooth inner lining surrounded by elastic and muscular layers that control blood pressure.',
        histologyNotes:
          'Intimal endothelium, smooth muscle media, and collagenous adventitia.',
      },
    ],
    cells: [
      {
        name: 'Vascular Endothelial Cell',
        role: 'Barrier & nitric oxide signaling',
        simpleExplanation:
          'Line every blood vessel and signal vessels when to widen or tighten.',
      },
      {
        name: 'Vascular Smooth Muscle Cell',
        role: 'Vessel tone regulation',
        simpleExplanation:
          'Adjusts vessel diameter to route blood where needed.',
      },
    ],
    molecules: [
      {
        name: 'Endothelial Nitric Oxide Synthase (NOS3)',
        category: 'enzyme',
        function: 'Produces nitric oxide to relax vascular smooth muscle.',
        referenceSource: 'UniProt: P29474',
      },
    ],
  },
  respiratory: {
    tissues: [
      {
        name: 'Pseudostratified Ciliated Airway Epithelium',
        category: 'Mucosal airway lining',
        simpleExplanation:
          'Mucus-producing lining with microscopic sweeping hairs (cilia) that clear dust.',
        histologyNotes:
          'Ciliated columnar cells, goblet cells, and basal progenitor cells over elastic lamina propria.',
      },
    ],
    cells: [
      {
        name: 'Ciliated Epithelial Cell & Goblet Cell',
        role: 'Mucociliary clearance',
        simpleExplanation:
          'Trap inhaled particles in mucus and sweep them upward out of the airways.',
      },
    ],
    molecules: [
      {
        name: 'Mucin-5B (MUC5B)',
        category: 'protein',
        function: 'Forms protective viscoelastic airway mucus layer.',
        referenceSource: 'UniProt: Q9HC84',
      },
    ],
  },
  digestive: {
    tissues: [
      {
        name: 'Gastrointestinal Mucosa & Smooth Muscle',
        category: 'Absorptive & peristaltic layers',
        simpleExplanation:
          'Folded inner absorptive lining powered by wave-like outer muscle rings.',
        histologyNotes:
          'Simple columnar epithelium with microvilli, lamina propria, submucosa, and muscularis externa.',
      },
    ],
    cells: [
      {
        name: 'Enterocyte & Parietal/Chief Cells',
        role: 'Enzyme secretion and nutrient absorption',
        simpleExplanation:
          'Specialized gut cells that break food down and pull nutrients into the bloodstream.',
      },
    ],
    molecules: [
      {
        name: 'Gastric H+/K+-ATPase (ATP4A)',
        category: 'enzyme',
        function: 'Proton pump generating gastric acidity for digestion and pathogen defense.',
        referenceSource: 'UniProt: P20648',
      },
    ],
  },
  endocrine: {
    tissues: [
      {
        name: 'Fenestrated Endocrine Glandular Tissue',
        category: 'Hormone-secreting epithelium',
        simpleExplanation:
          'Clusters of hormone-making cells next to leaky capillaries for rapid bloodstream release.',
        histologyNotes:
          'Follicular or cord-like secretory parenchyma intertwined with fenestrated capillary networks.',
      },
    ],
    cells: [
      {
        name: 'Endocrine Secretory Cell (e.g. Thyrocyte / Beta Cell)',
        role: 'Hormone synthesis & regulated secretion',
        simpleExplanation:
          'Sense blood levels and release chemical messengers (hormones) on demand.',
      },
    ],
    molecules: [
      {
        name: 'Insulin (INS) & Thyroxine Pathways',
        category: 'pathway',
        function: 'Coordinate systemic energy metabolism, glucose uptake, and growth.',
        referenceSource: 'UniProt: P01308',
      },
    ],
  },
  urinary: {
    tissues: [
      {
        name: 'Urothelium & Smooth Detrusor Muscle',
        category: 'Stretchable barrier epithelium',
        simpleExplanation:
          'Watertight, stretchable lining that expands safely as urine is stored.',
        histologyNotes:
          'Transitional epithelium (urothelium) with umbrella cells supported by layered smooth muscle.',
      },
    ],
    cells: [
      {
        name: 'Umbrella Cell (Urothelial Surface Cell)',
        role: 'Urine-blood permeability barrier',
        simpleExplanation:
          'Pliable surface cells that keep waste inside the urinary tract.',
      },
    ],
    molecules: [
      {
        name: 'Uroplakin-1A / 3A (UPK1A)',
        category: 'protein',
        function: 'Assembles rigid apical plaques protecting urothelium from urine solutes.',
        referenceSource: 'UniProt: O00322',
      },
    ],
  },
  reproductive: {
    tissues: [
      {
        name: 'Gonadal & Reproductive Mucosal/Muscular Tissue',
        category: 'Hormone-responsive specialized tissue',
        simpleExplanation:
          'Dynamic tissues that respond to cyclical hormones to support reproduction.',
        histologyNotes:
          'Cyclically remodeling epithelium, smooth muscle myometrium, and germ-cell niche stroma.',
      },
    ],
    cells: [
      {
        name: 'Granulosa / Sertoli & Smooth Muscle Cells',
        role: 'Gamete support & hormone production',
        simpleExplanation:
          'Nurturing cells that support reproductive cells and produce sex hormones.',
      },
    ],
    molecules: [
      {
        name: 'Estrogen Receptor Alpha (ESR1)',
        category: 'receptor',
        function: 'Nuclear hormone receptor regulating reproductive tissue gene transcription.',
        referenceSource: 'UniProt: P03372',
      },
    ],
  },
  lymphatic: {
    tissues: [
      {
        name: 'Lymphoid Reticular Tissue',
        category: 'Immune filtration meshwork',
        simpleExplanation:
          'A sponge-like immune filter where white blood cells inspect fluid for germs.',
        histologyNotes:
          'Reticular fiber stroma forming cortical follicles and paracortical T-cell zones.',
      },
    ],
    cells: [
      {
        name: 'B & T Lymphocytes, Macrophages',
        role: 'Adaptive & innate immune defense',
        simpleExplanation:
          'Defender white blood cells that recognize pathogens and coordinate targeted responses.',
      },
    ],
    molecules: [
      {
        name: 'Immunoglobulin G (IGHG1) & MHC Class I/II',
        category: 'protein',
        function: 'Antigen presentation and antibody-mediated pathogen neutralization.',
        referenceSource: 'Reactome: R-HSA-1280218',
      },
    ],
  },
  integumentary: {
    tissues: [
      {
        name: 'Stratified Squamous Epidermis & Fibrous Dermis',
        category: 'Protective barrier & connective layers',
        simpleExplanation:
          'Stacked waterproof skin cells over a tough, elastic collagen cushion.',
        histologyNotes:
          'Keratinized stratified squamous epithelium over papillary and reticular collagen/elastin dermis.',
      },
    ],
    cells: [
      {
        name: 'Keratinocyte & Melanocyte',
        role: 'Physical barrier & UV pigment protection',
        simpleExplanation:
          'Keratinocytes form the tough outer shield; melanocytes make pigment protecting DNA from sunlight.',
      },
    ],
    molecules: [
      {
        name: 'Keratin-1 / Keratin-10 (KRT1 / KRT10)',
        category: 'protein',
        function: 'Intermediate filaments providing mechanical resilience to skin cells.',
        referenceSource: 'UniProt: P04264',
      },
    ],
  },
};

export function getBiologicalHierarchy(
  structureId: string,
  system: AnatomySystem,
): BiologicalHierarchyProfile {
  return HIERARCHY_BY_STRUCTURE_ID[structureId] ?? HIERARCHY_BY_SYSTEM[system];
}
