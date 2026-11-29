import type { AnatomySystem, AnatomySystemInfo } from '@/types/anatomy';

export const ANATOMY_SYSTEMS: AnatomySystemInfo[] = [
  {
    id: 'skeletal',
    name: 'Skeletal System',
    description: 'The framework of 206 bones and joints that supports the body, protects organs, and enables movement.',
    color: '#e8e8e8',
    icon: 'Bone',
    structureCount: 206,
  },
  {
    id: 'muscular',
    name: 'Muscular System',
    description: 'Over 600 muscles that enable movement, maintain posture, and generate body heat.',
    color: '#c0392b',
    icon: 'Dumbbell',
    structureCount: 600,
  },
  {
    id: 'nervous',
    name: 'Nervous System',
    description: 'The brain, spinal cord, and nerves that coordinate body activities and process sensory information.',
    color: '#f1c40f',
    icon: 'Zap',
    structureCount: 100,
  },
  {
    id: 'cardiovascular',
    name: 'Cardiovascular System',
    description: 'The heart and blood vessels that circulate blood, delivering oxygen and nutrients throughout the body.',
    color: '#e74c3c',
    icon: 'Heart',
    structureCount: 60,
  },
  {
    id: 'respiratory',
    name: 'Respiratory System',
    description: 'The lungs and airways that enable breathing and gas exchange between the body and the environment.',
    color: '#3498db',
    icon: 'Wind',
    structureCount: 30,
  },
  {
    id: 'digestive',
    name: 'Digestive System',
    description: 'The organs that break down food into nutrients, absorb them, and eliminate waste products.',
    color: '#e67e22',
    icon: 'Apple',
    structureCount: 30,
  },
  {
    id: 'endocrine',
    name: 'Endocrine System',
    description: 'The glands that produce hormones regulating metabolism, growth, development, and reproduction.',
    color: '#9b59b6',
    icon: 'Droplets',
    structureCount: 20,
  },
  {
    id: 'urinary',
    name: 'Urinary System',
    description: 'The kidneys and urinary tract that filter blood, remove waste, and regulate fluid balance.',
    color: '#1abc9c',
    icon: 'Beaker',
    structureCount: 10,
  },
  {
    id: 'reproductive',
    name: 'Reproductive System',
    description: 'The organs and structures involved in producing offspring and sex hormones.',
    color: '#e91e63',
    icon: 'Baby',
    structureCount: 20,
  },
  {
    id: 'lymphatic',
    name: 'Lymphatic System',
    description: 'The network of vessels and organs that maintain fluid balance, absorb fats, and support immune defense.',
    color: '#2ecc71',
    icon: 'Shield',
    structureCount: 40,
  },
  {
    id: 'integumentary',
    name: 'Integumentary System',
    description: 'The skin, hair, and nails that protect the body from external damage, regulate temperature, and provide sensation.',
    color: '#d4a574',
    icon: 'Layers',
    structureCount: 10,
  },
];

export function getSystemById(id: AnatomySystem): AnatomySystemInfo | undefined {
  return ANATOMY_SYSTEMS.find((s) => s.id === id);
}

export function getSystemColor(id: AnatomySystem): string {
  return getSystemById(id)?.color ?? '#888888';
}
