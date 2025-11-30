
export enum CharacterClass {
  WARRIOR = 'Warrior',
  MAGE = 'Mage',
  ROGUE = 'Rogue',
  CLERIC = 'Cleric',
  RANGER = 'Ranger',
  PALADIN = 'Paladin',
  NECROMANCER = 'Necromancer',
  SKELETON = 'Skeleton' // Minion
}

export enum TerrainType {
  NORMAL = 0,
  WALL = 1,
  FOREST = 2,
  WATER = 3,
  SWAMP = 4,
  LAVA = 5
}

export enum StatusEffectType {
  POISON = 'POISON', // DOT
  STUN = 'STUN',     // Skip turn
  REGEN = 'REGEN',   // HOT
  BOOST = 'BOOST',   // Damage up
  SHIELD = 'SHIELD',  // Absorb damage
  SLOW = 'SLOW'      // Movement Cost x2
}

export interface StatusEffect {
  type: StatusEffectType;
  duration: number; // Turns remaining
  value?: number; // E.g., damage amount or heal amount
}

export interface Skill {
  name: string;
  cost: number;
  range: number;
  damage?: number;
  heal?: number;
  description: string;
  effect?: StatusEffect;
}

export interface Position {
  x: number;
  y: number;
}

export interface Character {
  id: string;
  ownerId: string; // The peerId of the player who controls this unit
  name: string;
  class: CharacterClass;
  hp: number;
  maxHp: number;
  shield: number; // New: Damage absorption
  energy: number; // Used for skills and movement
  maxEnergy: number;
  position: Position; // Grid coordinates
  statusEffects: StatusEffect[];
  isDead: boolean;
}

export interface BattleLog {
  id: string;
  text: string;
  color?: string;
}

export interface PlayerStats {
  damageDealt: number;
  healingDone: number;
  turnsTaken: number;
  kills: number;
}

export interface GameStats {
  host: PlayerStats;
  client: PlayerStats;
}

export interface AnimationEvent {
  id: string;
  targetPosition: Position;
  text: string;
  color: string; // TailWind Class or Hex
  type: 'DAMAGE' | 'HEAL' | 'BUFF' | 'MISS' | 'SUMMON' | 'CRIT';
  sourceId?: string; // ID of the character performing the action (for attacker animation)
}

export interface GameState {
  hostId: string;
  clientId: string | null;
  hostName: string;
  clientName: string;
  turn: number;
  activeCharacterId: string | null; // ID of the character whose turn it is
  characters: Character[];
  map: TerrainType[][]; // 2D Array representing the grid
  logs: BattleLog[];
  winner: string | null; // 'HOST' or 'CLIENT' or null
  status: 'LOBBY' | 'BATTLE' | 'GAMEOVER';
  stats: GameStats;
  lastEvents: AnimationEvent[]; // Cleared or overwritten on each action
}

export type ActionType = 'ATTACK' | 'SKILL' | 'WAIT' | 'MOVE';

export interface PlayerAction {
  type: ActionType;
  sourceId: string;
  targetId?: string; // For Attack/Skill
  targetPosition?: Position; // For Move/Summon
  skillName?: string;
  path?: Position[]; // For Move visuals (optional)
}