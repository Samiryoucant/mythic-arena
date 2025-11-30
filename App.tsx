
import React, { useState, useEffect, useRef } from 'react';
import { Peer, DataConnection } from 'peerjs';
import { GameState, PlayerAction, Character, CharacterClass, Position, AnimationEvent, TerrainType } from './types';
import { createInitialState, joinGame, processAction, remapSavedState, getDistance, isOccupied, getReachableTiles, hasLineOfSight, isValidPos } from './services/engine';
import CharacterCard from './components/CharacterCard';
import { CLASS_SKILLS, CLASS_ICONS, GRID_ROWS, GRID_COLS, INITIAL_STATS, VISION_RANGE, TERRAIN_CONFIG } from './constants';
import { v4 as uuidv4 } from 'uuid';

type AppMode = 'MENU' | 'RULES' | 'TEAM_SELECT' | 'JOIN_SETUP' | 'LOBBY' | 'GAME' | 'ERROR';

const App: React.FC = () => {
  // App State
  const [mode, setMode] = useState<AppMode>('MENU');
  const [myId, setMyId] = useState<string>('');
  const [myName, setMyName] = useState<string>('Hero');
  const [hostIdInput, setHostIdInput] = useState<string>('');
  const [connectionStatus, setConnectionStatus] = useState<string>('Disconnected');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [hasSavedGame, setHasSavedGame] = useState<boolean>(false);
  const [rulesTab, setRulesTab] = useState<'BASICS' | 'HEROES' | 'WORLD'>('BASICS');

  // Team Selection State
  const [selectedTeam, setSelectedTeam] = useState<CharacterClass[]>([CharacterClass.WARRIOR, CharacterClass.MAGE, CharacterClass.CLERIC]);

  // Game State
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [isHost, setIsHost] = useState<boolean>(false);
  const [selectedAction, setSelectedAction] = useState<'ATTACK' | 'SKILL' | 'MOVE' | null>(null);
  
  // UI State
  const [inspectedCharacterId, setInspectedCharacterId] = useState<string | null>(null);
  const [floatingTexts, setFloatingTexts] = useState<AnimationEvent[]>([]);
  const [triggerShake, setTriggerShake] = useState<boolean>(false);
  const [triggerCritFlash, setTriggerCritFlash] = useState<boolean>(false);

  const peerRef = useRef<Peer | null>(null);
  const connRef = useRef<DataConnection | null>(null);

  // Initialize Peer
  useEffect(() => {
    const initPeer = async () => {
      try {
        const { Peer } = await import('peerjs'); 
        const newPeer = new Peer();
        newPeer.on('open', (id) => {
          setMyId(id);
          setConnectionStatus('Online (Lobby)');
        });
        newPeer.on('connection', (conn) => {
          conn.on('data', (data: any) => handleDataReceived(data, conn));
          conn.on('open', () => {
             connRef.current = conn;
             setConnectionStatus('Opponent Connected');
          });
        });
        newPeer.on('error', (err) => {
          setErrorMsg("Connection Error. Refresh page.");
          setMode('ERROR');
        });
        peerRef.current = newPeer;
      } catch (e) {
        console.error("Failed to load peerjs", e);
      }
    };
    initPeer();
    const saved = localStorage.getItem('mythic_arena_save');
    if (saved) setHasSavedGame(true);
    return () => peerRef.current?.destroy();
  }, []);

  // Auto-Save and Event Handling
  useEffect(() => {
    if (gameState && gameState.status === 'BATTLE') {
      localStorage.setItem('mythic_arena_save', JSON.stringify(gameState));
      setHasSavedGame(true);
    } else if (gameState && gameState.status === 'GAMEOVER') {
      localStorage.removeItem('mythic_arena_save');
      setHasSavedGame(false);
    }

    // Handle Floating Texts & Animations
    if (gameState && gameState.lastEvents.length > 0) {
      const newEvents = gameState.lastEvents;
      setFloatingTexts(prev => [...prev, ...newEvents]);
      
      // Check for Critical Hits to trigger special FX
      if (newEvents.some(e => e.type === 'CRIT')) {
        setTriggerShake(true);
        setTriggerCritFlash(true);
        setTimeout(() => {
          setTriggerShake(false);
          setTriggerCritFlash(false);
        }, 600);
      }

      // Clear events after animation
      setTimeout(() => {
        setFloatingTexts(prev => prev.filter(e => !newEvents.some(ne => ne.id === e.id)));
      }, 2000);
    }
  }, [gameState]);

  const handleDataReceived = (data: any, conn: DataConnection) => {
    if (data.type === 'JOIN') {
      setGameState(prevState => {
        if (!prevState) return null;
        const newState = joinGame(prevState, conn.peer, data.name, data.team);
        conn.send({ type: 'STATE_UPDATE', state: newState });
        return newState;
      });
      setMode('GAME');
    } 
    else if (data.type === 'STATE_UPDATE') {
      setGameState(data.state);
      setMode('GAME');
    }
    else if (data.type === 'ACTION') {
      setGameState(prevState => {
        if (!prevState) return null;
        const newState = processAction(prevState, data.action);
        conn.send({ type: 'STATE_UPDATE', state: newState });
        return newState;
      });
    }
  };

  // --- Actions ---

  const activeChar = gameState?.characters.find(c => c.id === gameState.activeCharacterId);
  const isMyTurn = activeChar?.ownerId === myId;
  
  const inspectedChar = gameState?.characters.find(c => c.id === inspectedCharacterId);
  const displayedChar = inspectedChar || activeChar;
  const isSidebarInspectorMode = !!inspectedChar;

  // -- HELPER: Get Valid Moves via BFS --
  const getValidMoves = (): Position[] => {
    if (!activeChar || selectedAction !== 'MOVE' || !gameState) return [];
    return getReachableTiles(activeChar, gameState.map, gameState.characters);
  };

  // -- HELPER: Get Tiles in Attack/Skill Range --
  const getRangeTiles = (): Position[] => {
    if (!activeChar || !gameState) return [];
    if (selectedAction !== 'ATTACK' && selectedAction !== 'SKILL') return [];

    const skill = CLASS_SKILLS[activeChar.class];
    const range = selectedAction === 'ATTACK' 
       ? INITIAL_STATS[activeChar.class].attackRange 
       : skill.range;
    
    // Scan all tiles to see if they are within valid range and LOS
    const tiles: Position[] = [];
    for(let x=0; x<GRID_ROWS; x++) {
        for(let y=0; y<GRID_COLS; y++) {
            const dist = getDistance(activeChar.position, {x, y});
            if (dist <= range && dist > 0) {
               // Must have Line of Sight to include in range visualization
               if (hasLineOfSight(activeChar.position, {x, y}, gameState.map)) {
                  tiles.push({x, y});
               }
            }
        }
    }
    return tiles;
  };

  // -- HELPER: Get Valid Targets (Subset of Range) --
  const getValidTargets = (): string[] => {
    if (!activeChar || !gameState) return [];
    if (selectedAction !== 'ATTACK' && selectedAction !== 'SKILL') return [];
    
    const skill = CLASS_SKILLS[activeChar.class];
    const range = selectedAction === 'ATTACK' 
       ? INITIAL_STATS[activeChar.class].attackRange 
       : skill.range;

    const isAttack = selectedAction === 'ATTACK';
    const isSkill = selectedAction === 'SKILL';
    const isDamaging = isSkill && !!skill.damage;
    const isHealing = isSkill && !!skill.heal;

    return gameState.characters
      .filter(c => {
        if (c.isDead) return false;
        
        const dist = getDistance(activeChar.position, c.position);
        if (dist > range) return false;

        // Line of Sight Check
        if (!hasLineOfSight(activeChar.position, c.position, gameState.map)) return false;
        
        const isAlly = c.ownerId === activeChar.ownerId;
        
        if (isAttack) {
          return !isAlly; // Attack Enemies Only
        } else if (isSkill) {
           if (isDamaging) return !isAlly; // Fireball etc
           if (isHealing) return isAlly; // Heal Ally
           // Paladin Divine Guard targets Allies
           if (activeChar.class === CharacterClass.PALADIN) return isAlly; 
        }
        return true;
      })
      .map(c => c.id);
  };

  const validMoveTiles = getValidMoves();
  const rangeTiles = getRangeTiles();
  const validTargetIds = getValidTargets();

  // -- HELPER: Summoning Tiles for Necromancer --
  const getSummonTiles = (): Position[] => {
    if (!activeChar || selectedAction !== 'SKILL' || activeChar.class !== CharacterClass.NECROMANCER || !gameState) return [];
    const positions = [];
    // Adjacent, empty, non-wall
    const dirs = [[0,1], [0,-1], [1,0], [-1,0]];
    for (const [dx, dy] of dirs) {
      const nx = activeChar.position.x + dx;
      const ny = activeChar.position.y + dy;
      if (isValidPos({x: nx, y: ny}) && !isOccupied({x: nx, y: ny}, gameState.characters) && gameState.map[nx][ny] !== TerrainType.WALL) {
        positions.push({x: nx, y: ny});
      }
    }
    return positions;
  }
  const summonTiles = getSummonTiles();


  // -- Visibility Logic --
  const isTileVisible = (x: number, y: number): boolean => {
    if (!gameState) return false;
    if (gameState.winner) return true; 

    const myChars = gameState.characters.filter(c => c.ownerId === myId && !c.isDead);
    if (myChars.length === 0 && gameState.characters.some(c => c.ownerId === myId)) return false; 
    
    // Check vision range + LOS
    return myChars.some(c => {
      const dist = getDistance(c.position, { x, y });
      if (dist > VISION_RANGE) return false;
      return hasLineOfSight(c.position, {x, y}, gameState.map);
    });
  };

  const handleTileClick = (x: number, y: number) => {
    if (!gameState) return;

    const clickedChar = gameState.characters.find(c => !c.isDead && c.position.x === x && c.position.y === y);
    const visible = isTileVisible(x, y);

    if (!selectedAction) {
      if (visible && clickedChar) {
        setInspectedCharacterId(clickedChar.id);
      } else {
        setInspectedCharacterId(null);
      }
      return;
    }

    if (!isMyTurn) {
        if (visible && clickedChar) setInspectedCharacterId(clickedChar.id);
        return;
    }

    // You can't target what you can't see (usually)
    if (!visible) return;

    if (selectedAction === 'MOVE') {
      if (validMoveTiles.some(p => p.x === x && p.y === y)) {
         executeOrSendAction({ 
           type: 'MOVE', 
           sourceId: activeChar!.id, 
           targetPosition: { x, y } 
         });
         setSelectedAction(null);
         setInspectedCharacterId(null);
      }
    } else if (selectedAction === 'SKILL' && activeChar?.class === CharacterClass.NECROMANCER) {
      // Summon Logic
      if (summonTiles.some(p => p.x === x && p.y === y)) {
         executeOrSendAction({ 
           type: 'SKILL', 
           sourceId: activeChar!.id, 
           targetPosition: { x, y } 
         });
         setSelectedAction(null);
      }
    } else if ((selectedAction === 'ATTACK' || selectedAction === 'SKILL') && clickedChar) {
      if (validTargetIds.includes(clickedChar.id)) {
        executeOrSendAction({
          type: selectedAction,
          sourceId: activeChar!.id,
          targetId: clickedChar.id
        });
        setSelectedAction(null);
        setInspectedCharacterId(null);
      }
    }
  };

  const executeOrSendAction = (action: PlayerAction) => {
    if (isHost && gameState) {
      const newState = processAction(gameState, action);
      setGameState(newState);
      connRef.current?.send({ type: 'STATE_UPDATE', state: newState });
    } else {
      connRef.current?.send({ type: 'ACTION', action });
    }
  };

  const startHostingFlow = () => { setIsHost(true); setMode('TEAM_SELECT'); };
  const startJoiningFlow = () => { setIsHost(false); setMode('TEAM_SELECT'); };
  
  const loadSavedGame = () => {
    const saved = localStorage.getItem('mythic_arena_save');
    if (saved && myId) {
      try {
        const parsed = JSON.parse(saved);
        const remapped = remapSavedState(parsed, myId);
        setGameState(remapped);
        setIsHost(true);
        setMode('LOBBY');
      } catch (e) { setErrorMsg("Corrupt save file."); }
    }
  };

  const createGame = () => {
    if (!myId) return;
    setIsHost(true);
    const initial = createInitialState(myId, myName, selectedTeam);
    setGameState(initial);
    setMode('LOBBY');
  };

  const joinGameRequest = () => {
    if (!peerRef.current || !hostIdInput) return;
    setConnectionStatus('Connecting...');
    const conn = peerRef.current.connect(hostIdInput);
    conn.on('open', () => {
      conn.send({ type: 'JOIN', name: myName, team: selectedTeam });
      connRef.current = conn;
    });
    conn.on('data', (data) => handleDataReceived(data, conn));
  };

  const toggleClassSelection = (cls: CharacterClass) => {
    if (cls === CharacterClass.SKELETON) return; // Cannot select minion
    if (selectedTeam.includes(cls)) {
      if (selectedTeam.length > 1) setSelectedTeam(selectedTeam.filter(c => c !== cls));
    } else {
      if (selectedTeam.length < 3) setSelectedTeam([...selectedTeam, cls]);
    }
  };

  // Helper to get Color Theme for UI
  const getThemeColor = (forHost: boolean) => forHost ? 'blue' : 'green';

  const returnToMenu = () => {
    setGameState(null);
    setSelectedAction(null);
    setInspectedCharacterId(null);
    setFloatingTexts([]);
    setTriggerShake(false);
    setTriggerCritFlash(false);
    
    // Close active connection to allow fresh start
    if (connRef.current) {
      connRef.current.close();
      connRef.current = null;
    }
    setConnectionStatus('Online (Lobby)');
    
    localStorage.removeItem('mythic_arena_save');
    setHasSavedGame(false);

    setMode('MENU');
  };

  // --- RENDER ---

  if (mode === 'ERROR') return <div className="text-white bg-mythic-900 h-screen flex justify-center items-center">{errorMsg}</div>;

  if (mode === 'MENU') {
    return (
      <div className="h-screen relative overflow-hidden flex flex-col items-center justify-center">
        {/* Animated Background */}
        <div className="absolute inset-0 bg-gradient-to-br from-mythic-900 via-mythic-800 to-black z-0"></div>
        <div className="absolute inset-0 pattern-grid opacity-20 animate-subtle-zoom z-0"></div>
        <div className="absolute top-0 left-0 w-full h-full bg-[radial-gradient(circle_at_50%_50%,rgba(59,130,246,0.1),transparent_70%)] z-0"></div>

        <div className="relative z-10 text-center max-w-2xl w-full px-4">
           {/* Header */}
           <div className="mb-12 animate-float">
             <h1 className="text-6xl md:text-8xl font-cinzel text-transparent bg-clip-text bg-gradient-to-b from-mythic-gold to-yellow-600 drop-shadow-[0_5px_5px_rgba(0,0,0,0.8)]">
               MYTHIC
             </h1>
             <h2 className="text-4xl md:text-6xl font-cinzel text-gray-300 tracking-widest drop-shadow-md mt-2">
               ARENA
             </h2>
             <p className="text-gray-400 font-lato mt-4 tracking-wider uppercase text-xs md:text-sm">Peer-to-Peer Tactical Combat</p>
           </div>

           {/* Controls */}
           <div className="space-y-4 backdrop-blur-md bg-black/40 p-8 rounded-2xl border border-white/10 shadow-2xl">
              <input 
                type="text" 
                value={myName} 
                onChange={e => setMyName(e.target.value)} 
                className="w-full bg-mythic-900/80 border border-mythic-600 rounded p-3 mb-4 text-white text-center font-bold focus:outline-none focus:border-mythic-gold transition" 
                placeholder="Enter Your Name" 
              />
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                 <button onClick={startHostingFlow} disabled={!myId} className="group relative overflow-hidden rounded bg-blue-600 py-6 font-bold text-white transition-all hover:scale-105 shadow-lg shadow-blue-900/50">
                   <div className="text-2xl mb-1">👑</div>
                   <span className="relative z-10 block">Start Game</span>
                   <span className="text-xs font-normal opacity-80">(Create Lobby)</span>
                 </button>

                 <button onClick={startJoiningFlow} disabled={!myId} className="group relative overflow-hidden rounded bg-green-600 py-6 font-bold text-white transition-all hover:scale-105 shadow-lg shadow-green-900/50">
                    <div className="text-2xl mb-1">🤝</div>
                   <span className="relative z-10 block">Join Game</span>
                   <span className="text-xs font-normal opacity-80">(Enter Code)</span>
                 </button>
              </div>

              <button onClick={() => setMode('RULES')} className="w-full mt-2 py-3 border border-mythic-600 text-gray-400 text-sm hover:text-white hover:border-white rounded transition">
                 How to Play
              </button>

              {hasSavedGame && (
                 <button onClick={loadSavedGame} disabled={!myId} className="w-full mt-4 py-3 bg-gray-800 text-yellow-500 font-bold rounded border border-yellow-700 hover:bg-gray-700 hover:text-yellow-400 transition">
                   Resume Saved Battle
                 </button>
              )}
           </div>
           
           <div className="mt-4 flex items-center justify-center gap-2 text-[10px] text-gray-500 font-mono">
                <span className={`w-2 h-2 rounded-full ${myId ? 'bg-green-500 shadow-[0_0_5px_#10b981]' : 'bg-red-500 animate-pulse'}`}></span>
                {myId ? 'Connected to Network' : 'Establishing Connection...'}
           </div>
        </div>
      </div>
    );
  }

  if (mode === 'RULES') {
    return (
      <div className="h-screen bg-mythic-900 text-white flex flex-col items-center p-6 overflow-hidden relative">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,#1e293b_0%,#0f172a_100%)] z-0"></div>
        
        <div className="relative z-10 w-full max-w-4xl h-full flex flex-col">
          <h2 className="text-4xl font-cinzel text-mythic-gold text-center mb-6 drop-shadow-md">How To Play</h2>
          
          <div className="flex justify-center gap-4 mb-6 shrink-0">
             {['BASICS', 'HEROES', 'WORLD'].map((tab) => (
                <button 
                  key={tab}
                  onClick={() => setRulesTab(tab as any)} 
                  className={`px-6 py-2 rounded-full font-bold transition-all border ${rulesTab === tab ? 'bg-mythic-gold text-black border-mythic-gold scale-105' : 'bg-transparent text-gray-400 border-gray-600 hover:text-white'}`}
                >
                  {tab}
                </button>
             ))}
          </div>

          <div className="flex-1 bg-black/40 border border-white/10 rounded-xl p-6 overflow-y-auto scrollbar-default relative backdrop-blur-sm">
             
             {rulesTab === 'BASICS' && (
                <div className="space-y-8 animate-fade-in-up">
                  <section className="flex gap-4 items-start">
                     <div className="text-4xl">⚔️</div>
                     <div>
                       <h3 className="text-xl font-bold text-blue-400 mb-2">The Goal</h3>
                       <p className="text-gray-300 text-sm leading-relaxed">
                         You command a team of 3 Heroes. Your goal is to defeat all enemy heroes. 
                         The <span className="text-blue-400 font-bold">Blue Team</span> starts first, followed by the <span className="text-green-400 font-bold">Green Team</span>.
                       </p>
                     </div>
                  </section>

                  <section className="flex gap-4 items-start">
                     <div className="text-4xl">⚡</div>
                     <div>
                       <h3 className="text-xl font-bold text-yellow-400 mb-2">Energy & Actions</h3>
                       <p className="text-gray-300 text-sm leading-relaxed">
                         Every character has an <span className="text-blue-400">Energy Bar</span>. 
                         Moving, Attacking, and using Skills costs Energy. 
                         If you run out, use the <strong>Wait</strong> action to recharge.
                         <br/><br/>
                         <span className="text-gray-400 italic">Tip: You regenerate 10 Energy automatically every turn!</span>
                       </p>
                     </div>
                  </section>

                  <section className="flex gap-4 items-start">
                     <div className="text-4xl">👆</div>
                     <div>
                       <h3 className="text-xl font-bold text-white mb-2">Easy Controls</h3>
                       <p className="text-gray-300 text-sm leading-relaxed">
                         <strong>To Move:</strong> Tap "Move" then tap any <span className="text-blue-400 font-bold">Blue Tile 👣</span>.<br/>
                         <strong>To Attack:</strong> Tap "Attack" then tap any <span className="text-red-500 font-bold">Red Sword ⚔️</span>.<br/>
                         <strong>To Use Skill:</strong> Tap the "Skill" button (requires Energy).
                       </p>
                     </div>
                  </section>
                </div>
             )}

             {rulesTab === 'HEROES' && (
               <div className="grid grid-cols-1 md:grid-cols-2 gap-4 animate-fade-in-up">
                  {Object.values(CharacterClass).filter(c => c !== CharacterClass.SKELETON).map(cls => (
                    <div key={cls} className="bg-mythic-800/50 p-4 rounded border border-gray-700 flex items-center gap-4">
                       <div className="text-3xl bg-black/50 w-12 h-12 flex items-center justify-center rounded-full border border-gray-600">
                         {CLASS_ICONS[cls]}
                       </div>
                       <div>
                         <h4 className="font-bold text-mythic-gold">{cls}</h4>
                         <p className="text-xs text-gray-400 mt-1">{CLASS_SKILLS[cls].description}</p>
                         <div className="mt-1 flex gap-2 text-[10px] uppercase font-bold text-gray-500">
                            <span>Cost: {CLASS_SKILLS[cls].cost} EN</span>
                            <span>Range: {CLASS_SKILLS[cls].range}</span>
                         </div>
                       </div>
                    </div>
                  ))}
               </div>
             )}

             {rulesTab === 'WORLD' && (
               <div className="space-y-6 animate-fade-in-up">
                  <div className="p-4 bg-gray-800 rounded border-l-4 border-green-700">
                    <h4 className="font-bold text-green-400 text-lg flex items-center gap-2">🌲 Forests</h4>
                    <p className="text-sm text-gray-300 mt-1">
                      Standing in a forest makes you harder to hit! <br/>
                      <strong>Effect:</strong> 15% Chance to Dodge attacks completely. <br/>
                      <strong>Cost:</strong> High movement cost.
                    </p>
                  </div>

                  <div className="p-4 bg-gray-800 rounded border-l-4 border-blue-700">
                    <h4 className="font-bold text-blue-400 text-lg flex items-center gap-2">🌊 Water</h4>
                    <p className="text-sm text-gray-300 mt-1">
                      Deep water slows you down significantly. <br/>
                      <strong>Cost:</strong> Very High movement cost.
                    </p>
                  </div>

                  <div className="p-4 bg-gray-800 rounded border-l-4 border-gray-500">
                    <h4 className="font-bold text-gray-400 text-lg flex items-center gap-2">🧱 Walls</h4>
                    <p className="text-sm text-gray-300 mt-1">
                      Cannot be moved through. Walls also block your Line of Sight and ranged attacks.
                    </p>
                  </div>

                  <div className="p-4 bg-gray-800 rounded border-l-4 border-black">
                    <h4 className="font-bold text-gray-200 text-lg flex items-center gap-2">🌫️ Fog of War</h4>
                    <p className="text-sm text-gray-300 mt-1">
                      You can only see enemies within range of your heroes. Use this to sneak up on your opponent!
                    </p>
                  </div>
               </div>
             )}

          </div>

          <button onClick={() => setMode('MENU')} className="mt-6 w-full py-4 bg-mythic-800 hover:bg-gray-700 border border-gray-600 rounded text-gray-300 hover:text-white transition font-bold uppercase tracking-widest">
            Back to Menu
          </button>
        </div>
      </div>
    );
  }

  if (mode === 'TEAM_SELECT') {
    return (
      <div className="h-screen bg-mythic-900 text-white p-6 flex flex-col items-center justify-center overflow-hidden">
        <h2 className="text-3xl font-cinzel text-mythic-gold mb-2">Assemble Your Team</h2>
        <p className="text-gray-400 mb-8">Select 3 Heroes to bring into battle</p>
        
        <div className="flex flex-wrap justify-center gap-4 mb-8 max-w-4xl">
          {Object.values(CharacterClass).filter(c => c !== CharacterClass.SKELETON).map((cls) => (
            <div key={cls} onClick={() => toggleClassSelection(cls)} className={`w-28 h-36 p-2 rounded-lg border-2 cursor-pointer transition-all flex flex-col items-center justify-center gap-2 hover:scale-105 ${selectedTeam.includes(cls) ? 'bg-mythic-800 border-mythic-gold shadow-[0_0_15px_rgba(251,191,36,0.4)]' : 'bg-mythic-900 border-mythic-700 opacity-60'}`}>
              <div className="text-4xl">{CLASS_ICONS[cls]}</div>
              <div className="font-bold text-sm">{cls}</div>
              {selectedTeam.includes(cls) && <div className="text-xs text-green-400">Selected</div>}
            </div>
          ))}
        </div>

        <div className="flex gap-4 items-center">
          <button onClick={() => setMode('MENU')} className="px-6 py-3 rounded border border-mythic-600 text-gray-400 hover:bg-mythic-800">Back</button>
          
          {isHost ? (
             <button onClick={createGame} disabled={selectedTeam.length !== 3} className={`px-10 py-3 rounded font-bold text-white text-lg shadow-xl ${selectedTeam.length === 3 ? 'bg-blue-600 hover:bg-blue-500' : 'bg-gray-700 cursor-not-allowed'}`}>
               Create Lobby
             </button>
          ) : (
             <button onClick={() => setMode('JOIN_SETUP')} disabled={selectedTeam.length !== 3} className={`px-10 py-3 rounded font-bold text-white text-lg shadow-xl ${selectedTeam.length === 3 ? 'bg-green-600 hover:bg-green-500' : 'bg-gray-700 cursor-not-allowed'}`}>
               Next: Enter Code
             </button>
          )}
        </div>
      </div>
    );
  }

  if (mode === 'JOIN_SETUP') {
    return (
      <div className="h-screen bg-mythic-900 text-white p-6 flex flex-col items-center justify-center">
         <h2 className="text-3xl font-cinzel text-green-400 mb-6">Join a Friend</h2>
         <div className="bg-mythic-800 p-8 rounded-xl border border-mythic-600 shadow-2xl w-full max-w-md">
            <label className="block text-gray-400 mb-2 text-sm uppercase font-bold">Paste Room Code:</label>
            <input 
              type="text" 
              placeholder="e.g. 1234-abcd-5678" 
              value={hostIdInput} 
              onChange={e => setHostIdInput(e.target.value)} 
              className="w-full bg-black border border-gray-600 rounded p-4 text-white text-lg font-mono focus:border-green-500 focus:outline-none mb-6" 
            />
            
            <div className="flex flex-col gap-3">
              <button onClick={joinGameRequest} disabled={!hostIdInput} className="w-full py-4 bg-green-600 hover:bg-green-500 rounded font-bold text-white text-xl transition shadow-lg disabled:opacity-50">
                Connect To Game
              </button>
              <button onClick={() => setMode('TEAM_SELECT')} className="w-full py-3 bg-transparent border border-gray-600 text-gray-400 rounded hover:text-white">
                Back to Team Select
              </button>
            </div>
         </div>
      </div>
    )
  }

  if (mode === 'LOBBY') {
    return (
      <div className="h-screen bg-mythic-900 flex flex-col items-center justify-center p-4 text-white overflow-hidden">
        <h2 className="text-3xl font-cinzel text-blue-400 mb-4">Lobby Created!</h2>
        <div className="bg-mythic-800 p-8 rounded-xl border border-blue-600/50 shadow-2xl max-w-lg w-full text-center">
          <p className="text-gray-300 mb-4">Send this code to your friend:</p>
          <div onClick={() => navigator.clipboard.writeText(myId)} className="bg-black p-6 rounded-lg text-2xl font-mono text-blue-400 border border-blue-900 mb-6 break-all cursor-pointer hover:bg-gray-900 transition flex flex-col items-center gap-2">
             {myId}
             <span className="text-xs text-gray-600 uppercase">Click to Copy</span>
          </div>
          
          <div className="flex items-center justify-center gap-3 text-lg font-bold text-blue-200 animate-pulse">
            <div className="w-3 h-3 bg-blue-500 rounded-full"></div>
            Waiting for player to join...
          </div>
          
          <button onClick={() => setMode('MENU')} className="mt-8 text-sm text-gray-500 hover:text-white underline">Cancel & Return</button>
        </div>
      </div>
    );
  }

  // --- BATTLE VIEW ---
  const myStats = isHost ? gameState?.stats.host : gameState?.stats.client;
  const oppStats = isHost ? gameState?.stats.client : gameState?.stats.host;
  const winnerName = gameState?.winner === 'HOST' ? gameState.hostName : gameState?.clientName;
  const isWinner = (gameState?.winner === 'HOST' && isHost) || (gameState?.winner === 'CLIENT' && !isHost);
  
  // Theme for UI elements: Blue if I am Host, Green if I am Client
  const myUITheme = isHost ? 'blue' : 'green';
  const oppUITheme = isHost ? 'green' : 'blue';

  return (
    <div className="h-screen bg-mythic-900 text-gray-200 font-lato flex flex-col overflow-hidden relative">
      
      {/* CRIT FLASH EFFECT */}
      {triggerCritFlash && (
        <div className="absolute inset-0 z-50 pointer-events-none bg-red-500/40 mix-blend-overlay animate-flash-red"></div>
      )}

      {/* OPPONENT THINKING INDICATOR */}
      {!isMyTurn && !gameState?.winner && (
        <div className="absolute top-0 left-0 w-full h-1 z-50 overflow-hidden">
          <div className={`w-full h-full bg-gradient-to-r from-transparent ${isHost ? 'via-green-500' : 'via-blue-500'} to-transparent animate-shimmer`} style={{ backgroundSize: '200% 100%', animation: 'shimmer 2s infinite linear' }}></div>
          <style>{`@keyframes shimmer { 0% { background-position: 200% 0; } 100% { background-position: -200% 0; } }`}</style>
        </div>
      )}

      {/* Header */}
      <div className="h-16 bg-mythic-800 border-b border-mythic-700 flex items-center justify-between px-6 shrink-0 z-20 shadow-lg">
        <div className="flex items-center gap-4">
          <h1 className="font-cinzel font-bold text-mythic-gold text-lg hidden md:block">Mythic Arena</h1>
          <div className={`px-4 py-1.5 rounded-full text-xs font-bold flex items-center gap-2 border shadow-sm ${isMyTurn ? `bg-${myUITheme}-900 text-${myUITheme}-300 border-${myUITheme}-600` : `bg-${oppUITheme}-900/50 text-gray-400 border-gray-700`}`}>
            {isMyTurn ? "YOUR TURN" : "OPPONENT'S TURN"}
            {!isMyTurn && <div className={`w-2 h-2 rounded-full bg-${oppUITheme}-400 animate-pulse`}/>}
          </div>
        </div>
        <div className="flex gap-4 items-center">
           <div className="text-sm text-gray-400 font-mono">Turn {gameState?.turn}</div>
           <button onClick={returnToMenu} className="text-xs border border-gray-600 px-3 py-1 rounded hover:bg-red-900 hover:text-white transition">Quit</button>
        </div>
      </div>

      <div className="flex-1 flex overflow-hidden">
        
        {/* SIDEBAR */}
        <div className="w-72 bg-mythic-800 border-r border-mythic-700 flex flex-col shrink-0 hidden md:flex z-10">
          <div className="p-4 border-b border-mythic-700">
            <div className="flex justify-between items-center mb-2">
               <h3 className="text-xs uppercase text-gray-500 font-bold">
                 {isSidebarInspectorMode ? "Inspected Unit" : "Active Unit"}
               </h3>
               {isSidebarInspectorMode && (
                 <button onClick={() => setInspectedCharacterId(null)} className="text-[10px] text-gray-400 hover:text-white underline">Close</button>
               )}
            </div>
            {displayedChar ? (
              <CharacterCard 
                character={displayedChar} 
                isActive={displayedChar.id === activeChar?.id} 
                isOwner={displayedChar.ownerId === myId}
                // Host ID is always BLUE, Client is always GREEN
                teamColor={displayedChar.ownerId === gameState?.hostId ? 'blue' : 'green'} 
                variant="detail" 
              />
            ) : <div className="text-gray-600 text-sm">No active unit</div>}
          </div>
          <div className="flex-1 overflow-y-auto p-4 flex flex-col-reverse gap-2 scrollbar-default">
            {[...(gameState?.logs || [])].reverse().map(log => (
              <div key={log.id} className={`text-xs ${log.color || 'text-gray-400'} border-b border-gray-700 pb-1`}>{log.text}</div>
            ))}
          </div>
        </div>

        {/* MAIN GRID AREA */}
        <div className={`flex-1 bg-black relative flex items-center justify-center overflow-hidden p-2 md:p-4 ${triggerShake ? 'animate-shake' : ''}`}>
           
           {/* GAME OVER STATS MODAL */}
           {gameState?.winner && (
             <div className="absolute inset-0 bg-black/90 z-50 flex items-center justify-center flex-col p-6 animate-fade-in">
               <div className="bg-mythic-800 border-2 border-mythic-gold rounded-lg p-8 max-w-2xl w-full shadow-2xl relative">
                  <h1 className={`text-5xl font-cinzel text-center mb-2 ${isWinner ? 'text-mythic-gold' : 'text-red-500'}`}>
                    {isWinner ? 'VICTORY' : 'DEFEAT'}
                  </h1>
                  <p className="text-center text-gray-400 mb-8 font-cinzel">Winner: {winnerName}</p>

                  <div className="grid grid-cols-2 gap-8 mb-8">
                    {/* My Stats */}
                    <div className={`bg-${myUITheme}-900/30 p-4 rounded border border-${myUITheme}-600`}>
                      <h3 className={`text-center font-bold text-${myUITheme}-400 mb-3 border-b border-gray-700 pb-2`}>YOU ({isHost ? 'Host' : 'Client'})</h3>
                      <div className="space-y-2 text-sm">
                        <div className="flex justify-between"><span>Damage Dealt</span><span className="font-mono text-yellow-400">{myStats?.damageDealt}</span></div>
                        <div className="flex justify-between"><span>Healing Done</span><span className="font-mono text-green-400">{myStats?.healingDone}</span></div>
                        <div className="flex justify-between"><span>Kills</span><span className="font-mono text-red-400">{myStats?.kills}</span></div>
                        <div className="flex justify-between"><span>Turns</span><span className="font-mono text-blue-400">{myStats?.turnsTaken}</span></div>
                      </div>
                    </div>

                    {/* Opponent Stats */}
                     <div className={`bg-${oppUITheme}-900/30 p-4 rounded border border-${oppUITheme}-600`}>
                      <h3 className={`text-center font-bold text-${oppUITheme}-400 mb-3 border-b border-gray-700 pb-2`}>OPPONENT</h3>
                      <div className="space-y-2 text-sm">
                        <div className="flex justify-between"><span>Damage Dealt</span><span className="font-mono text-yellow-400">{oppStats?.damageDealt}</span></div>
                        <div className="flex justify-between"><span>Healing Done</span><span className="font-mono text-green-400">{oppStats?.healingDone}</span></div>
                        <div className="flex justify-between"><span>Kills</span><span className="font-mono text-red-400">{oppStats?.kills}</span></div>
                        <div className="flex justify-between"><span>Turns</span><span className="font-mono text-blue-400">{oppStats?.turnsTaken}</span></div>
                      </div>
                    </div>
                  </div>

                  <button onClick={returnToMenu} className="w-full bg-mythic-blue hover:bg-blue-600 py-3 rounded text-white font-bold transition">Return to Main Menu</button>
               </div>
             </div>
           )}

           {/* The Grid Container - Centered and Contained */}
           <div className="flex items-center justify-center w-full h-full">
             <div 
                className="grid gap-1 relative shadow-2xl bg-black p-1 rounded-lg border border-mythic-800" 
                style={{ 
                  gridTemplateColumns: `repeat(${GRID_COLS}, 1fr)`, 
                  gridTemplateRows: `repeat(${GRID_ROWS}, 1fr)`,
                  // Force the grid to fit within the smallest dimension available, keeping square aspect ratio
                  // We subtract header (4rem) + action bar (6rem) + padding (~2rem) = ~12rem space needed vertically
                  width: 'min(100%, calc(100vh - 12rem))', 
                  height: 'min(100%, calc(100vh - 12rem))',
                  aspectRatio: '1 / 1'
                }}
             >
               {gameState?.map.map((row, x) => (
                  row.map((terrain, y) => {
                    const visible = isTileVisible(x, y);
                    const char = gameState?.characters.find(c => !c.isDead && c.position.x === x && c.position.y === y);
                    const isMoveTarget = visible && validMoveTiles.some(p => p.x === x && p.y === y);
                    const isSummonTarget = visible && summonTiles.some(p => p.x === x && p.y === y);
                    const isAttackTarget = visible && char && validTargetIds.includes(char.id);
                    const isInspected = char && char.id === inspectedCharacterId;
                    
                    // Range Visualization
                    const isInAttackRange = visible && rangeTiles.some(p => p.x === x && p.y === y);

                    const terrainStyle = TERRAIN_CONFIG[terrain];

                    // Filter floating text for this tile
                    const tileEvents = floatingTexts.filter(e => e.targetPosition.x === x && e.targetPosition.y === y);

                    // ATTACKER ANIMATION LOGIC: Check if this char is the source of any current event
                    const isAttacking = char && floatingTexts.some(e => e.sourceId === char.id);

                    return (
                      <div 
                        key={`${x}-${y}`} 
                        onClick={() => handleTileClick(x, y)}
                        className={`
                          w-full h-full rounded transition-all duration-200 flex items-center justify-center relative overflow-visible
                          ${!visible ? 'fog-tile' : terrainStyle.color}
                          ${isMoveTarget ? `ring-2 ring-${myUITheme}-400 cursor-pointer animate-pulse z-10 bg-${myUITheme}-500/30` : 'border border-black/20'}
                          ${isSummonTarget ? 'ring-2 ring-green-500 cursor-pointer animate-pulse z-10' : ''}
                          ${isInAttackRange && !char && !isMoveTarget ? 'bg-orange-500/20 border-orange-500/40' : ''} 
                          ${isAttackTarget ? 'cursor-pointer' : ''}
                          ${isInspected ? 'ring-2 ring-white z-30' : ''}
                        `}
                      >
                        {/* Range Overlay for Attack/Skill */}
                        {isInAttackRange && !char && !isMoveTarget && (
                          <div className="absolute inset-0 bg-orange-500/10 pointer-events-none"></div>
                        )}

                        {/* Character Token */}
                        {visible && char && (
                          <div className={`w-full h-full p-0.5 relative z-20 ${isAttacking ? 'animate-lunge z-50' : ''}`}>
                            <CharacterCard 
                              character={char} 
                              isActive={char.id === gameState?.activeCharacterId} 
                              isOwner={char.ownerId === myId} 
                              teamColor={char.ownerId === gameState?.hostId ? 'blue' : 'green'}
                              variant="grid"
                              isValidTarget={!!isAttackTarget}
                            />
                          </div>
                        )}

                        {/* Terrain Icon Overlay (Trees/Water) */}
                        {visible && !char && (
                            <div className="opacity-30 pointer-events-none text-lg select-none">
                                {terrain === TerrainType.FOREST && '🌲'}
                                {terrain === TerrainType.WATER && '🌊'}
                                {terrain === TerrainType.WALL && '🧱'}
                            </div>
                        )}

                        {/* Event Visuals & Floating Text */}
                        {visible && tileEvents.map((evt) => (
                          <React.Fragment key={evt.id}>
                             {/* Visual Effects Layer */}
                             {evt.type === 'DAMAGE' && <div className="absolute inset-0 bg-red-500/50 animate-slash z-40" style={{ clipPath: 'polygon(0 0, 100% 0, 100% 20%, 0 100%)' }}></div>}
                             {evt.type === 'CRIT' && (
                               <>
                                 <div className="absolute inset-0 bg-yellow-500/80 animate-ping-once rounded-full z-40 box-border border-4 border-red-600"></div>
                                 <div className="absolute inset-0 bg-white/60 animate-pulse z-40"></div>
                               </>
                             )}
                             {evt.type === 'HEAL' && <div className="absolute inset-0 border-2 border-green-400 rounded-full animate-ping-once z-40"></div>}
                             {evt.type === 'MISS' && <div className="absolute inset-0 bg-gray-500/30 skew-x-12 animate-pulse z-40"></div>}
                             
                             {/* Text */}
                             <div className={`absolute -top-4 left-1/2 -translate-x-1/2 w-[200%] text-center font-bold z-50 pointer-events-none drop-shadow-md whitespace-nowrap
                               ${evt.type === 'CRIT' ? 'animate-crit-bounce text-5xl md:text-6xl font-black drop-shadow-[0_0_10px_rgba(255,0,0,0.8)] z-[60] stroke-black' : 'animate-float-up text-sm md:text-xl'} 
                               ${evt.color} shadow-black`}
                             >
                                {evt.text}
                             </div>
                          </React.Fragment>
                        ))}
                      </div>
                    );
                  })
               ))}
             </div>
           </div>
        </div>
      </div>

      {/* ACTION BAR */}
      <div className={`bg-mythic-800 border-t border-mythic-700 p-4 flex items-center justify-center gap-4 shrink-0 shadow-[0_-5px_15px_rgba(0,0,0,0.5)] z-20 h-24 ${!isMyTurn ? 'opacity-50 grayscale pointer-events-none' : ''}`}>
        {isMyTurn && activeChar && !gameState?.winner ? (
          <>
            <button 
              onClick={() => setSelectedAction('MOVE')}
              className={`px-4 md:px-6 py-2 rounded font-bold border transition-all ${selectedAction === 'MOVE' ? `bg-${myUITheme}-600 border-${myUITheme}-400 text-white shadow-lg scale-105` : `bg-mythic-900 border-mythic-600 text-gray-300 hover:border-${myUITheme}-500`}`}
            >
              🏃 Move
            </button>
            
            <button 
              onClick={() => setSelectedAction('ATTACK')}
              className={`px-4 md:px-6 py-2 rounded font-bold border transition-all ${selectedAction === 'ATTACK' ? 'bg-red-600 border-red-400 text-white shadow-lg scale-105' : 'bg-mythic-900 border-mythic-600 text-gray-300 hover:border-red-500'}`}
            >
              ⚔️ Attack
            </button>
            
            <button 
              onClick={() => setSelectedAction('SKILL')}
              disabled={activeChar.energy < CLASS_SKILLS[activeChar.class].cost}
              className={`px-4 md:px-6 py-2 rounded font-bold border transition-all ${selectedAction === 'SKILL' ? 'bg-purple-600 border-purple-400 text-white shadow-lg scale-105' : 'bg-mythic-900 border-mythic-600 text-gray-300 hover:border-purple-500'}`}
            >
              ✨ {CLASS_SKILLS[activeChar.class].name}
            </button>

            <button 
              onClick={() => executeOrSendAction({ type: 'WAIT', sourceId: activeChar.id })}
              className="px-4 md:px-6 py-2 rounded font-bold border bg-mythic-900 border-mythic-600 text-gray-300 hover:bg-gray-700"
            >
              ⏳ Wait
            </button>

            <div className="absolute -top-10 bg-black/80 text-white px-4 py-1 rounded-full text-xs pointer-events-none backdrop-blur-sm border border-gray-600">
               {selectedAction === 'MOVE' && `Select a highlighted tile. Costs Energy based on terrain.`}
               {selectedAction === 'ATTACK' && "Basic Attack. Select an Enemy."}
               {selectedAction === 'SKILL' && `Cost: ${CLASS_SKILLS[activeChar.class].cost} Energy. ${CLASS_SKILLS[activeChar.class].description}`}
               {!selectedAction && "Choose an action or Click a unit to inspect."}
            </div>
          </>
        ) : (
          <div className="text-gray-500 italic flex items-center gap-2">
             {!gameState?.winner && "Opponent is thinking..."}
          </div>
        )}
      </div>

    </div>
  );
};

export default App;
