
import { CharacterClass, StatusEffectType, TerrainType, Skill } from './types';

// Increased to 8x8 for better terrain play
export const GRID_ROWS = 8;
export const GRID_COLS = 8;
export const VISION_RANGE = 4; // Reduced slightly due to terrain blocking

export const TERRAIN_CONFIG = {
  [TerrainType.NORMAL]: { cost: 10, color: 'bg-mythic-800', name: 'Ground' },
  [TerrainType.WALL]:   { cost: 999, color: 'bg-gray-600', name: 'Wall' }, // Impassable
  [TerrainType.FOREST]: { cost: 20, color: 'bg-green-900', name: 'Forest' },
  [TerrainType.WATER]:  { cost: 30, color: 'bg-blue-900', name: 'Water' },
  [TerrainType.SWAMP]:  { 
    cost: 15, 
    color: 'bg-purple-900/40', 
    name: 'Swamp',
    effect: { type: StatusEffectType.SLOW, duration: 1 } 
  },
  [TerrainType.LAVA]:   { 
    cost: 10, 
    color: 'bg-orange-800/60', 
    name: 'Corrupted Ground',
    effect: { type: StatusEffectType.POISON, duration: 2, value: 15 }
  },
};

// 0: Normal, 1: Wall, 2: Forest, 3: Water, 4: Swamp, 5: Lava
export const INITIAL_MAP: TerrainType[][] = [
  [0, 0, 0, 2, 0, 4, 4, 0],
  [0, 0, 1, 1, 2, 0, 0, 0],
  [0, 0, 0, 5, 5, 0, 3, 3],
  [2, 1, 0, 5, 5, 0, 3, 3],
  [2, 1, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 2, 2, 1, 0, 0],
  [4, 4, 3, 3, 0, 0, 0, 0],
  [4, 0, 3, 0, 0, 0, 0, 0],
];

export interface ClassStats {
  hp: number;
  energy: number;
  maxEnergy?: number;
  moveRange: number; // Deprecated in favor of Energy Cost, but kept for UI hint
  attackRange: number; // For basic attack
}

export const INITIAL_STATS: Record<CharacterClass, ClassStats> = {
  [CharacterClass.WARRIOR]:     { hp: 130, energy: 40, attackRange: 1, moveRange: 3 },
  [CharacterClass.MAGE]:        { hp: 70,  energy: 100, attackRange: 4, moveRange: 3 },
  [CharacterClass.ROGUE]:       { hp: 90,  energy: 60, attackRange: 1, moveRange: 4 },
  [CharacterClass.CLERIC]:      { hp: 80,  energy: 80, attackRange: 3, moveRange: 3 },
  [CharacterClass.RANGER]:      { hp: 100, energy: 50, attackRange: 5, moveRange: 3 },
  [CharacterClass.PALADIN]:     { hp: 140, energy: 50, attackRange: 1, moveRange: 3 },
  [CharacterClass.NECROMANCER]: { hp: 75,  energy: 90, attackRange: 3, moveRange: 2 },
  [CharacterClass.SKELETON]:    { hp: 40,  energy: 30, attackRange: 1, moveRange: 3 },
};

export const CLASS_ICONS: Record<CharacterClass, string> = {
  [CharacterClass.WARRIOR]: '🛡️',
  [CharacterClass.MAGE]: '🔮',
  [CharacterClass.ROGUE]: '🗡️',
  [CharacterClass.CLERIC]: '✨',
  [CharacterClass.RANGER]: '🏹',
  [CharacterClass.PALADIN]: '✝️',
  [CharacterClass.NECROMANCER]: '💀',
  [CharacterClass.SKELETON]: '🦴',
};

export const CLASS_PORTRAITS: Record<CharacterClass, string> = {
  [CharacterClass.WARRIOR]: 'https://api.dicebear.com/9.x/adventurer/svg?seed=Felix&backgroundColor=b6e3f4',
  [CharacterClass.MAGE]: 'https://api.dicebear.com/9.x/adventurer/svg?seed=Sophia&backgroundColor=c0aede',
  [CharacterClass.ROGUE]: 'https://api.dicebear.com/9.x/adventurer/svg?seed=Jack&backgroundColor=ffdfbf',
  [CharacterClass.CLERIC]: 'https://api.dicebear.com/9.x/adventurer/svg?seed=Anna&backgroundColor=d1d4f9',
  [CharacterClass.RANGER]: 'https://api.dicebear.com/9.x/adventurer/svg?seed=Oliver&backgroundColor=c1f4c5',
  [CharacterClass.PALADIN]: 'https://api.dicebear.com/9.x/adventurer/svg?seed=Alexander&backgroundColor=f0f0f0',
  [CharacterClass.NECROMANCER]: 'https://api.dicebear.com/9.x/adventurer/svg?seed=Raven&backgroundColor=333333',
  [CharacterClass.SKELETON]: 'https://api.dicebear.com/9.x/adventurer/svg?seed=Bones&backgroundColor=1a1a1a',
};

export const EFFECT_ICONS: Record<StatusEffectType, string> = {
  [StatusEffectType.POISON]: '☠️',
  [StatusEffectType.STUN]: '💫',
  [StatusEffectType.REGEN]: '🌿',
  [StatusEffectType.BOOST]: '💪',
  [StatusEffectType.SHIELD]: '🛡️',
  [StatusEffectType.SLOW]: '🐌',
};

export { type Skill }; // Export type for reuse

export const CLASS_SKILLS: Record<CharacterClass, Skill> = {
  [CharacterClass.WARRIOR]: { 
    name: "Stun Bash", 
    cost: 30, 
    range: 1,
    damage: 15, 
    description: "Stuns adjacent enemy for 1 turn",
    effect: { type: StatusEffectType.STUN, duration: 1 }
  },
  [CharacterClass.MAGE]: { 
    name: "Fireball",    
    cost: 45, 
    range: 4,
    damage: 50, 
    description: "Massive damage at range (50 DMG)" 
  },
  [CharacterClass.ROGUE]: { 
    name: "Poison Edge",    
    cost: 25, 
    range: 1,
    damage: 15, 
    description: "15 DMG + Poison (10 DMG/turn)",
    effect: { type: StatusEffectType.POISON, duration: 3, value: 10 }
  },
  [CharacterClass.CLERIC]: { 
    name: "Rejuvenate",        
    cost: 35, 
    range: 4,
    heal: 20,   
    description: "Heals ally within 4 tiles",
    effect: { type: StatusEffectType.REGEN, duration: 3, value: 10 }
  },
  [CharacterClass.RANGER]: { 
    name: "Snipe",      
    cost: 40, 
    range: 6,
    damage: 35, 
    description: "Long range shot (35 DMG)" 
  },
  [CharacterClass.PALADIN]: { 
    name: "Divine Guard",      
    cost: 40, 
    range: 3,
    description: "Grant 40 Shield to an ally",
    effect: { type: StatusEffectType.SHIELD, duration: 3, value: 40 }
  },
  [CharacterClass.NECROMANCER]: { 
    name: "Raise Dead",      
    cost: 60, 
    range: 1,
    description: "Summon a Skeleton minion",
  },
  [CharacterClass.SKELETON]: {
    name: "Rattle",
    cost: 99,
    range: 0,
    description: "Just a bag of bones"
  }
};

export const SYSTEM_INSTRUCTION = `UNUSED`;
