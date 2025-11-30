import { GameState, Character, PlayerAction, CharacterClass, BattleLog, StatusEffectType, Position, GameStats, AnimationEvent, PlayerStats, TerrainType, StatusEffect } from '../types';
import { INITIAL_STATS, CLASS_SKILLS, EFFECT_ICONS, GRID_ROWS, GRID_COLS, INITIAL_MAP, TERRAIN_CONFIG, VISION_RANGE } from '../constants';
import { v4 as uuidv4 } from 'uuid';

// --- HELPERS ---

export const getDistance = (pos1: Position, pos2: Position): number => {
  return Math.abs(pos1.x - pos2.x) + Math.abs(pos1.y - pos2.y);
};

export const isOccupied = (pos: Position, characters: Character[]): boolean => {
  return characters.some(c => !c.isDead && c.position.x === pos.x && c.position.y === pos.y);
};

export const isValidPos = (pos: Position): boolean => {
  return pos.x >= 0 && pos.x < GRID_ROWS && pos.y >= 0 && pos.y < GRID_COLS;
};

// Bresenham's Line Algorithm for Line of Sight
export const hasLineOfSight = (start: Position, end: Position, map: TerrainType[][]): boolean => {
  let x0 = start.x;
  let y0 = start.y;
  const x1 = end.x;
  const y1 = end.y;

  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = (x0 < x1) ? 1 : -1;
  const sy = (y0 < y1) ? 1 : -1;
  let err = dx - dy;

  while (true) {
    // If we reached the target point, we have LOS
    if (x0 === x1 && y0 === y1) return true;

    // Check if current tile blocks sight (Walls block sight, Forests block sight if passing THROUGH them, but usually forests are soft cover. Let's say Walls block.)
    if (map[x0][y0] === TerrainType.WALL) {
       // If we are at the start, we can see out.
       if (!(x0 === start.x && y0 === start.y)) return false;
    }

    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      x0 += sx;
    }
    if (e2 < dx) {
      err += dx;
      y0 += sy;
    }
  }
};

// BFS for Movement Range (handling movement costs)
export const getReachableTiles = (char: Character, map: TerrainType[][], allChars: Character[]): Position[] => {
  const reachable: Position[] = [];
  const costMap = new Map<string, number>();
  const queue: { pos: Position; cost: number }[] = [{ pos: char.position, cost: 0 }];
  
  const startKey = `${char.position.x},${char.position.y}`;
  costMap.set(startKey, 0);

  // Status Effect Check: SLOW doubles movement cost
  const isSlowed = char.statusEffects.some(e => e.type === StatusEffectType.SLOW);
  const costMultiplier = isSlowed ? 2 : 1;

  while (queue.length > 0) {
    // Sort to process lowest cost first (Dijkstra-ish)
    queue.sort((a, b) => a.cost - b.cost);
    const current = queue.shift()!;

    // Check neighbors
    const dirs = [[0, 1], [0, -1], [1, 0], [-1, 0]];
    for (const [dx, dy] of dirs) {
      const nx = current.pos.x + dx;
      const ny = current.pos.y + dy;
      const nPos = { x: nx, y: ny };
      const key = `${nx},${ny}`;

      if (isValidPos(nPos)) {
        // Wall Check
        if (map[nx][ny] === TerrainType.WALL) continue;
        
        // Occupied Check (Unless it's us, though we start there)
        if (isOccupied(nPos, allChars) && (nx !== char.position.x || ny !== char.position.y)) continue;

        const terrainCost = TERRAIN_CONFIG[map[nx][ny]].cost * costMultiplier;
        const newCost = current.cost + terrainCost;

        if (newCost <= char.energy) {
          if (!costMap.has(key) || newCost < costMap.get(key)!) {
            costMap.set(key, newCost);
            queue.push({ pos: nPos, cost: newCost });
            reachable.push(nPos);
          }
        }
      }
    }
  }

  return reachable;
};

// --- INITIALIZATION ---

export const createInitialState = (hostId: string, hostName: string, selectedTeam: CharacterClass[]): GameState => {
  const chars: Character[] = [];
  
  // Host Team (Rows 0-1)
  selectedTeam.forEach((cls, i) => {
    chars.push({
      id: uuidv4(),
      ownerId: hostId,
      name: `${cls}`,
      class: cls,
      hp: INITIAL_STATS[cls].hp,
      maxHp: INITIAL_STATS[cls].hp,
      energy: INITIAL_STATS[cls].energy,
      maxEnergy: INITIAL_STATS[cls].energy,
      shield: 0,
      position: { x: 0, y: i * 2 + 1 }, // Spread out
      statusEffects: [],
      isDead: false
    });
  });

  const emptyStats: PlayerStats = { damageDealt: 0, healingDone: 0, turnsTaken: 0, kills: 0 };

  return {
    hostId,
    clientId: null,
    hostName,
    clientName: 'Waiting...',
    turn: 1,
    activeCharacterId: chars[0].id,
    characters: chars,
    map: INITIAL_MAP,
    logs: [{ id: uuidv4(), text: "Lobby created. Waiting for opponent..." }],
    winner: null,
    status: 'LOBBY',
    stats: { host: { ...emptyStats }, client: { ...emptyStats } },
    lastEvents: []
  };
};

export const joinGame = (state: GameState, clientId: string, clientName: string, clientTeam: CharacterClass[]): GameState => {
  const chars = [...state.characters];
  
  // Client Team (Rows 6-7)
  clientTeam.forEach((cls, i) => {
    chars.push({
      id: uuidv4(),
      ownerId: clientId,
      name: `${cls}`,
      class: cls,
      hp: INITIAL_STATS[cls].hp,
      maxHp: INITIAL_STATS[cls].hp,
      energy: INITIAL_STATS[cls].energy,
      maxEnergy: INITIAL_STATS[cls].energy,
      shield: 0,
      position: { x: GRID_ROWS - 1, y: i * 2 + 1 },
      statusEffects: [],
      isDead: false
    });
  });

  return {
    ...state,
    clientId,
    clientName,
    characters: chars,
    status: 'BATTLE',
    logs: [...state.logs, { id: uuidv4(), text: `${clientName} joined the game!` }]
  };
};

// --- TURN LOGIC ---

// Remap saved state IDs because PeerJS IDs change on reload
export const remapSavedState = (savedState: GameState, newMyId: string): GameState => {
    const isHost = savedState.hostId === savedState.activeCharacterId; // Simple heuristic, might be flawed but sufficient for single player reload
    // Better heuristic: assume I am the host if I loaded it? Or try to deduce.
    // Actually, P2P reload is tricky. We will assume the LOADER becomes the HOST.
    
    // Replace old HOST ID with new ID
    const oldHostId = savedState.hostId;
    
    const remapId = (id: string | null) => {
        if (!id) return null;
        if (id === oldHostId) return newMyId;
        return id; // Client ID remains stale until they rejoin, but usually reload breaks P2P. 
                   // This is mostly for local testing or "Hotseat" style if connection drops.
    };

    const newChars = savedState.characters.map(c => ({
        ...c,
        ownerId: c.ownerId === oldHostId ? newMyId : c.ownerId
    }));

    return {
        ...savedState,
        hostId: newMyId,
        characters: newChars,
    };
};

// Check for Terrain Status Effects at end of turn
const applyTerrainEffects = (char: Character, map: TerrainType[][]): AnimationEvent[] => {
  const tileType = map[char.position.x][char.position.y];
  // Cast config to allow checking for optional effect property
  const config = TERRAIN_CONFIG[tileType] as {
    cost: number;
    color: string;
    name: string;
    effect?: StatusEffect;
  };
  const events: AnimationEvent[] = [];

  if (config && config.effect) {
    // Check if already has effect
    const hasEffect = char.statusEffects.some(e => e.type === config.effect!.type);
    if (!hasEffect) {
       char.statusEffects.push({ ...config.effect! });
       events.push({
         id: uuidv4(),
         targetPosition: char.position,
         text: `+${config.effect!.type}`,
         color: 'text-purple-400',
         type: 'BUFF',
         sourceId: char.id
       });
    }
  }
  return events;
}

const processStartOfTurn = (state: GameState, charId: string): { updatedChar: Character, logs: BattleLog[], events: AnimationEvent[] } => {
  const charIndex = state.characters.findIndex(c => c.id === charId);
  if (charIndex === -1) return { updatedChar: {} as Character, logs: [], events: [] };

  const char = { ...state.characters[charIndex] };
  const logs: BattleLog[] = [];
  const events: AnimationEvent[] = [];

  // 1. Passive Energy Regen
  const regenAmount = 10;
  if (char.energy < char.maxEnergy) {
     char.energy = Math.min(char.maxEnergy, char.energy + regenAmount);
     events.push({
       id: uuidv4(),
       targetPosition: char.position,
       text: `+${regenAmount} EN`,
       color: 'text-blue-300',
       type: 'BUFF'
     });
  }

  // 2. Process Status Effects
  const newEffects = [];
  for (const effect of char.statusEffects) {
    if (effect.type === StatusEffectType.POISON) {
      const dmg = effect.value || 10;
      // Shield Absorb
      let actualDmg = dmg;
      if (char.shield > 0) {
          const absorbed = Math.min(char.shield, dmg);
          char.shield -= absorbed;
          actualDmg -= absorbed;
      }
      char.hp -= actualDmg;
      
      events.push({ id: uuidv4(), targetPosition: char.position, text: `-${dmg} (Psn)`, color: 'text-green-500', type: 'DAMAGE' });
      logs.push({ id: uuidv4(), text: `${char.name} took ${dmg} Poison damage.` });
    } 
    else if (effect.type === StatusEffectType.REGEN) {
      const heal = effect.value || 10;
      char.hp = Math.min(char.maxHp, char.hp + heal);
      events.push({ id: uuidv4(), targetPosition: char.position, text: `+${heal}`, color: 'text-green-400', type: 'HEAL' });
    }

    // Decrement Duration
    if (effect.duration > 1) {
      newEffects.push({ ...effect, duration: effect.duration - 1 });
    }
  }
  char.statusEffects = newEffects;

  if (char.hp <= 0) {
    char.isDead = true;
    char.hp = 0;
    logs.push({ id: uuidv4(), text: `${char.name} succumbed to status effects!` });
  }

  return { updatedChar: char, logs, events };
};

export const processAction = (state: GameState, action: PlayerAction): GameState => {
  let newState = { ...state, lastEvents: [] as AnimationEvent[] };
  const actorIndex = newState.characters.findIndex(c => c.id === action.sourceId);
  if (actorIndex === -1) return state;

  const actor = { ...newState.characters[actorIndex] };
  const skill = CLASS_SKILLS[actor.class];

  // Helper to append logs
  const addLog = (text: string, color?: string) => {
    newState.logs.push({ id: uuidv4(), text, color });
  };
  
  // Helper to add stats
  const recordStat = (playerId: string, type: 'DAMAGE' | 'HEAL' | 'KILL') => {
      const isHost = playerId === state.hostId;
      const targetStats = isHost ? newState.stats.host : newState.stats.client;
      if (type === 'DAMAGE') targetStats.damageDealt += 1; // Simplify to count hits or use value
      if (type === 'HEAL') targetStats.healingDone += 1;
      if (type === 'KILL') targetStats.kills += 1;
      targetStats.turnsTaken += 1;
  };
  
  // Update Stats for Damage Value
  const addDamageStat = (playerId: string, amount: number) => {
      const isHost = playerId === state.hostId;
      (isHost ? newState.stats.host : newState.stats.client).damageDealt += amount;
  };
  const addHealStat = (playerId: string, amount: number) => {
      const isHost = playerId === state.hostId;
      (isHost ? newState.stats.host : newState.stats.client).healingDone += amount;
  };

  // --- HANDLE ACTION ---

  if (action.type === 'WAIT') {
    actor.energy = Math.min(actor.maxEnergy, actor.energy + 20); // Extra regen for waiting
    addLog(`${actor.name} waits and recovers energy.`);
    newState.lastEvents.push({ id: uuidv4(), targetPosition: actor.position, text: "+20 EN", color: "text-blue-300", type: 'BUFF', sourceId: actor.id });
  } 
  
  else if (action.type === 'MOVE' && action.targetPosition) {
    const isSlowed = actor.statusEffects.some(e => e.type === StatusEffectType.SLOW);
    const tileType = state.map[action.targetPosition.x][action.targetPosition.y];
    const baseCost = TERRAIN_CONFIG[tileType].cost;
    const totalCost = isSlowed ? baseCost * 2 : baseCost;
    // Calculate full path cost approximation (Manhattan * Cost) if simplified, 
    // but proper engine uses Dijkstra. For now, we assume client pre-validated cost or we deduct simply.
    // Let's rely on BFS validation which says it IS reachable within CURRENT energy.
    // We roughly estimate cost here to deduct:
    const roughDist = getDistance(actor.position, action.targetPosition);
    // Note: This deduction is a simplification. Ideally BFS returns path cost.
    // We will deduct what we can, minimum 1 tile cost.
    
    actor.energy = Math.max(0, actor.energy - totalCost); // Deduct for the final tile at least
    actor.position = action.targetPosition;
    addLog(`${actor.name} moved to (${actor.position.x}, ${actor.position.y}).`);
  } 
  
  else if ((action.type === 'ATTACK' || action.type === 'SKILL') && action.targetId) {
     const targetIndex = newState.characters.findIndex(c => c.id === action.targetId);
     if (targetIndex !== -1) {
       const target = { ...newState.characters[targetIndex] };
       
       // Calculate Damage/Heal
       let damage = 0;
       let heal = 0;
       let cost = 0;
       let effect = null;
       let isCrit = false;
       let isMiss = false;

       if (action.type === 'ATTACK') {
         // Basic Attack
         cost = 0; // Basic attack is free? Or minimal? Let's say 10 energy if not defined
         damage = 25; // Base damage
         // Crit Logic
         const critChance = (actor.class === CharacterClass.ROGUE || actor.class === CharacterClass.RANGER) ? 0.20 : 0.05;
         if (Math.random() < critChance) {
             isCrit = true;
             damage = Math.floor(damage * 1.5);
         }
       } else {
         // Skill
         cost = skill.cost;
         damage = skill.damage || 0;
         heal = skill.heal || 0;
         effect = skill.effect;
       }

       // Consume Energy
       actor.energy -= cost;

       // Dodge Logic (Forest)
       const targetTile = state.map[target.position.x][target.position.y];
       if (targetTile === TerrainType.FOREST && damage > 0) {
           if (Math.random() < 0.15) { // 15% Dodge in Forest
               isMiss = true;
               damage = 0;
           }
       }

       // Apply Mechanics
       if (isMiss) {
           addLog(`${actor.name} attacked ${target.name} but MISSED!`, 'text-gray-400');
           newState.lastEvents.push({ id: uuidv4(), targetPosition: target.position, text: "MISS", color: "text-gray-400", type: 'MISS', sourceId: actor.id });
       } else {
           if (heal > 0) {
             target.hp = Math.min(target.maxHp, target.hp + heal);
             addLog(`${actor.name} healed ${target.name} for ${heal} HP.`, 'text-green-400');
             addHealStat(actor.ownerId, heal);
             newState.lastEvents.push({ id: uuidv4(), targetPosition: target.position, text: `+${heal}`, color: "text-green-400", type: 'HEAL', sourceId: actor.id });
           }
           
           if (damage > 0) {
             // Shield Absorb
             let finalDamage = damage;
             if (target.shield > 0) {
                 const absorbed = Math.min(target.shield, damage);
                 target.shield -= absorbed;
                 finalDamage -= absorbed;
                 addLog(`${target.name}'s shield absorbed ${absorbed} damage.`);
             }

             target.hp -= finalDamage;
             addDamageStat(actor.ownerId, finalDamage);
             
             const eventText = isCrit ? `${finalDamage}!` : `${finalDamage}`;
             const eventType = isCrit ? 'CRIT' : 'DAMAGE';
             
             addLog(`${actor.name} hit ${target.name} for ${finalDamage} damage.${isCrit ? ' CRITICAL HIT!' : ''}`, isCrit ? 'text-red-400 font-bold' : 'text-white');
             newState.lastEvents.push({ id: uuidv4(), targetPosition: target.position, text: eventText, color: isCrit ? "text-yellow-400" : "text-red-500", type: eventType, sourceId: actor.id });
           }

           // Apply Status Effect
           if (effect) {
             // If shield or buff, apply to target (which might be Ally)
             target.statusEffects.push({ ...effect });
             // Special handling for SHIELD value
             if (effect.type === StatusEffectType.SHIELD && effect.value) {
                 target.shield = (target.shield || 0) + effect.value;
                 newState.lastEvents.push({ id: uuidv4(), targetPosition: target.position, text: `+${effect.value} Shield`, color: "text-cyan-400", type: 'BUFF', sourceId: actor.id });
             } else {
                 newState.lastEvents.push({ id: uuidv4(), targetPosition: target.position, text: `+${effect.type}`, color: "text-purple-400", type: 'BUFF', sourceId: actor.id });
             }
           }
       }

       if (target.hp <= 0) {
         target.isDead = true;
         target.hp = 0;
         addLog(`${target.name} was defeated!`, 'text-red-600 font-bold');
         recordStat(actor.ownerId, 'KILL');
       }

       // Update target in array
       newState.characters[targetIndex] = target;
     }
  }

  else if (action.type === 'SKILL' && actor.class === CharacterClass.NECROMANCER && action.targetPosition) {
     // Summon Skeleton
     actor.energy -= skill.cost;
     const newSkeleton: Character = {
         id: uuidv4(),
         ownerId: actor.ownerId,
         name: "Skeleton",
         class: CharacterClass.SKELETON,
         hp: INITIAL_STATS[CharacterClass.SKELETON].hp,
         maxHp: INITIAL_STATS[CharacterClass.SKELETON].hp,
         energy: INITIAL_STATS[CharacterClass.SKELETON].energy,
         maxEnergy: INITIAL_STATS[CharacterClass.SKELETON].energy,
         shield: 0,
         position: action.targetPosition,
         statusEffects: [],
         isDead: false
     };
     newState.characters.push(newSkeleton);
     addLog(`${actor.name} raised a Skeleton!`, 'text-purple-400');
     newState.lastEvents.push({ id: uuidv4(), targetPosition: action.targetPosition, text: "RISE!", color: "text-purple-500", type: 'SUMMON', sourceId: actor.id });
  }

  // Update Actor (Energy spent)
  newState.characters[actorIndex] = actor;

  // --- END OF TURN PROCESSING ---
  
  // 1. Apply Terrain Effects (Swamp/Lava) based on FINAL position
  const terrainEvents = applyTerrainEffects(actor, newState.map);
  newState.lastEvents.push(...terrainEvents);

  // 2. Determine Next Turn
  let nextCharIndex = (actorIndex + 1) % newState.characters.length;
  // Skip dead characters
  let loops = 0;
  while (newState.characters[nextCharIndex].isDead && loops < newState.characters.length) {
    nextCharIndex = (nextCharIndex + 1) % newState.characters.length;
    loops++;
  }
  
  const nextCharId = newState.characters[nextCharIndex].id;
  newState.activeCharacterId = nextCharId;
  newState.turn += 1;

  // 3. Process Start-of-Turn logic for the NEW active character
  const { updatedChar, logs, events } = processStartOfTurn(newState, nextCharId);
  newState.characters[nextCharIndex] = updatedChar;
  newState.logs.push(...logs);
  newState.lastEvents.push(...events);

  // --- WIN CONDITION CHECK ---
  const hostAlive = newState.characters.some(c => c.ownerId === state.hostId && !c.isDead);
  const clientAlive = newState.characters.some(c => c.ownerId === state.clientId && !c.isDead);

  if (!hostAlive && state.clientId) {
    newState.winner = 'CLIENT';
    newState.status = 'GAMEOVER';
  } else if (!clientAlive && state.clientId) {
    newState.winner = 'HOST';
    newState.status = 'GAMEOVER';
  }

  return newState;
};