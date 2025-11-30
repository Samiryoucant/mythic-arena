
import React, { useEffect, useState } from 'react';
import { Character, CharacterClass, StatusEffectType } from '../types';
import { CLASS_ICONS, CLASS_PORTRAITS, EFFECT_ICONS, INITIAL_STATS } from '../constants';

interface CharacterCardProps {
  character: Character;
  isActive: boolean;
  isOwner: boolean;
  teamColor: 'blue' | 'green'; // New Prop for strict team coloring
  onClick?: () => void;
  variant?: 'grid' | 'detail';
  isValidTarget?: boolean;
}

const CharacterCard: React.FC<CharacterCardProps> = ({ character, isActive, isOwner, teamColor, onClick, variant = 'detail', isValidTarget }) => {
  const [prevHp, setPrevHp] = useState(character.hp);
  const [animClass, setAnimClass] = useState('');

  // Stats
  const stats = INITIAL_STATS[character.class];

  // Detect Status Effects
  const isPoisoned = character.statusEffects.some(e => e.type === StatusEffectType.POISON);
  const isStunned = character.statusEffects.some(e => e.type === StatusEffectType.STUN);
  const isRegen = character.statusEffects.some(e => e.type === StatusEffectType.REGEN);
  const isBoosted = character.statusEffects.some(e => e.type === StatusEffectType.BOOST);
  const hasShield = (character.shield || 0) > 0;

  // Handle HP Change Animations
  useEffect(() => {
    if (character.hp < prevHp) {
      setAnimClass('animate-shake bg-red-900/60');
      setTimeout(() => setAnimClass(''), 500);
    } else if (character.hp > prevHp) {
      setAnimClass('animate-flash-green');
      setTimeout(() => setAnimClass(''), 500);
    }
    setPrevHp(character.hp);
  }, [character.hp, prevHp]);

  const hpPercentage = Math.max(0, Math.min(100, (character.hp / character.maxHp) * 100));
  const energyPercentage = Math.max(0, Math.min(100, (character.energy / character.maxEnergy) * 100));
  const shieldWidth = Math.min(100, (character.shield / character.maxHp) * 100);
  
  // -- COLOR THEME RESOLVER --
  // Use specific shades for Blue (Host) and Green (Client)
  const theme = {
    blue: {
      border: 'border-blue-500',
      ring: 'ring-blue-500',
      glow: 'shadow-[0_0_15px_rgba(59,130,246,0.6)]',
      text: 'text-blue-400',
      bg: 'bg-blue-600',
      badge: 'bg-blue-600 border-blue-400',
      bgGradient: 'from-gray-900 to-blue-900/40'
    },
    green: {
      border: 'border-green-500',
      ring: 'ring-green-500',
      glow: 'shadow-[0_0_15px_rgba(34,197,94,0.6)]',
      text: 'text-green-400',
      bg: 'bg-green-600',
      badge: 'bg-green-600 border-green-400',
      bgGradient: 'from-gray-900 to-green-900/40'
    }
  }[teamColor];

  // Base Styling
  let borderColor = 'border-mythic-700'; // Default dark border
  let ringClass = '';
  let glow = '';
  let opacity = 'opacity-100';
  
  if (character.isDead) {
    borderColor = 'border-gray-800 grayscale';
    opacity = 'opacity-40';
  } else if (isActive) {
    // Active Unit gets strong glow in Team Color
    borderColor = `${theme.border} z-10`;
    ringClass = `ring-4 ${theme.ring}`;
    glow = theme.glow;
  } else if (isValidTarget) {
    // Valid Attack Target gets RED pulsing
    borderColor = 'border-red-500 cursor-pointer';
    ringClass = 'ring-4 ring-red-500';
    glow = 'shadow-[0_0_10px_rgba(239,68,68,0.6)] animate-pulse';
  } else {
    // Standard state: clearer border to show team. 
    // Using border-opacity-70 usually, but let's make it solid for visibility.
    borderColor = `${theme.border} border-opacity-60`; 
    if (onClick) {
       borderColor = `${theme.border} hover:border-white cursor-pointer hover:border-opacity-100`;
    }
  }

  // --- GRID VARIANT (Compact) ---
  if (variant === 'grid') {
    return (
      <div 
        onClick={!character.isDead ? onClick : undefined}
        className={`
          group
          w-full h-full bg-mythic-800 border-2 ${borderColor} ${ringClass} ${glow} 
          rounded-md relative transition-all duration-300 flex flex-col items-center justify-center
          ${animClass} ${isActive ? 'scale-110 z-20' : ''} ${opacity}
          ${isPoisoned ? 'status-poison' : ''}
          ${isStunned ? 'status-stun' : ''}
          ${isBoosted ? 'status-boost' : ''}
        `}
      >
        {/* Team Indicator Dot - Explicit Corner Mark */}
        {isOwner && <div className={`absolute top-0 right-0 w-3 h-3 ${theme.bg} rounded-bl-md shadow z-10`}></div>}
        
        {/* VISUAL EFFECTS OVERLAYS */}
        {isPoisoned && (
          <div className="absolute inset-0 overflow-hidden rounded-md opacity-30 pointer-events-none">
            <div className="absolute bottom-0 left-0 w-full h-full bg-gradient-to-t from-green-900 to-transparent animate-pulse"></div>
            <div className="absolute top-1 right-1 text-xs animate-bounce">☠️</div>
          </div>
        )}
        {isRegen && (
           <div className="absolute inset-0 rounded-md pointer-events-none overflow-hidden">
             <div className="absolute w-full h-full flex justify-center items-end animate-float opacity-50">
               <span className="text-green-400 text-[10px]">+</span>
             </div>
           </div>
        )}
        {isStunned && (
          <div className="absolute -top-3 left-1/2 transform -translate-x-1/2 z-20 animate-spin-slow text-lg filter drop-shadow-md">
            💫
          </div>
        )}
        {hasShield && (
          <div className="absolute inset-0 border-2 border-cyan-400 opacity-60 rounded-md pointer-events-none box-border shadow-[inset_0_0_10px_rgba(34,211,238,0.4)]"></div>
        )}

        {/* Status Icons Row (Tiny) */}
        <div className="absolute -top-1.5 left-0 w-full flex justify-center gap-0.5 z-10 pointer-events-none">
          {character.statusEffects.map((effect, idx) => (
             <span key={idx} className="text-[8px] bg-black/80 rounded-full px-1 border border-gray-600 shadow-sm">{EFFECT_ICONS[effect.type]}</span>
          ))}
        </div>

        {/* Main Icon */}
        <div className={`text-3xl md:text-2xl leading-none filter drop-shadow-md relative z-0 ${character.class === CharacterClass.SKELETON ? 'text-gray-400' : ''}`}>
           {CLASS_ICONS[character.class as CharacterClass]}
        </div>
        
        {/* Bars */}
        <div className="w-[90%] h-1.5 bg-gray-800 rounded-full mt-1 overflow-hidden z-10 relative border border-gray-600">
          <div className="h-full bg-red-500 transition-all duration-500 relative" style={{ width: `${hpPercentage}%` }}>
          </div>
          {hasShield && <div className="absolute top-0 left-0 h-full bg-cyan-400/70 mix-blend-screen" style={{ width: `${shieldWidth}%` }}></div>}
        </div>
        
        {/* Simplified Grid: Removed Energy Bar to reduce noise, visible in Tooltip */}

        {/* HOVER TOOLTIP */}
        <div className="absolute bottom-full mb-2 left-1/2 transform -translate-x-1/2 w-36 bg-black/95 border border-mythic-600 rounded p-2 text-xs text-gray-200 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-50 shadow-xl flex flex-col gap-1">
          <div className={`font-bold ${theme.text} text-center border-b border-gray-700 pb-1 mb-1`}>{character.name}</div>
          <div className="flex justify-between"><span>HP:</span> <span className="text-red-400 font-mono">{character.hp}/{character.maxHp} {hasShield && `(+${character.shield})`}</span></div>
          <div className="flex justify-between"><span>Energy:</span> <span className="text-blue-400 font-mono">{character.energy}/{character.maxEnergy}</span></div>
          <div className="flex justify-between"><span>Move:</span> <span className="text-white">{stats.moveRange}</span></div>
          <div className="flex justify-between"><span>Range:</span> <span className="text-white">{stats.attackRange}</span></div>
        </div>
      </div>
    );
  }

  // --- DETAIL VARIANT (Portrait + Full Stats) ---
  return (
    <div className={`bg-mythic-800 border-2 ${theme.border} ${glow} rounded-lg shadow-md relative ${animClass} overflow-hidden`}>
      {/* Header / Portrait Background - Uses Team Gradient */}
      <div className={`relative h-20 bg-gradient-to-b ${theme.bgGradient} flex items-center px-3 gap-3`}>
         {/* Portrait */}
         <div className={`w-14 h-14 rounded-full border-2 ${theme.border} bg-black overflow-hidden shrink-0 shadow-lg relative z-10`}>
           <img src={CLASS_PORTRAITS[character.class as CharacterClass]} alt={character.class} className="w-full h-full object-cover" />
         </div>
         
         <div className="flex flex-col z-10">
            <h3 className={`font-cinzel font-bold ${theme.text} text-lg leading-none shadow-black drop-shadow-md`}>{character.name}</h3>
            <span className="text-xs text-gray-400 flex items-center gap-1 mt-1 font-mono uppercase tracking-wide">
              {CLASS_ICONS[character.class as CharacterClass]} {character.class}
            </span>
         </div>
         
         {isOwner && <div className={`absolute top-2 right-2 px-2 py-1 ${theme.badge} text-[10px] text-white rounded shadow-sm uppercase font-bold tracking-wider`}>YOU</div>}
      </div>

      <div className="p-3 space-y-3 relative">
        {/* HP Bar */}
        <div className="space-y-1">
          <div className="flex justify-between text-[10px] text-gray-400 font-bold uppercase tracking-wider">
             <span>Health {hasShield && <span className="text-cyan-400">(+{character.shield})</span>}</span>
             <span className="text-red-400">{character.hp}/{character.maxHp}</span>
          </div>
          <div className="w-full bg-gray-900 h-2.5 rounded-full overflow-hidden border border-gray-700 relative shadow-inner">
             <div className="h-full bg-gradient-to-r from-red-600 to-red-500 transition-all duration-500" style={{ width: `${hpPercentage}%` }}/>
             {hasShield && <div className="absolute top-0 left-0 h-full bg-cyan-400/50 transition-all" style={{ width: `${shieldWidth}%` }}></div>}
          </div>
        </div>

        {/* Energy Bar */}
        <div className="space-y-1">
          <div className="flex justify-between text-[10px] text-gray-400 font-bold uppercase tracking-wider">
            <span>Energy</span>
            <span className="text-blue-400">{character.energy}/{character.maxEnergy}</span>
          </div>
          <div className="w-full bg-gray-900 h-2.5 rounded-full overflow-hidden border border-gray-700 shadow-inner">
            <div className="h-full bg-gradient-to-r from-blue-600 to-blue-500 transition-all duration-500" style={{ width: `${energyPercentage}%` }}/>
          </div>
        </div>
        
        {/* Status Effects Row */}
        {character.statusEffects.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
             {character.statusEffects.map((e, i) => (
               <div key={i} className="flex items-center gap-1 bg-black/60 px-2 py-1 rounded border border-gray-700 text-[10px] text-gray-300 shadow-sm">
                 <span>{EFFECT_ICONS[e.type]}</span>
                 <span>{e.type} ({e.duration})</span>
               </div>
             ))}
          </div>
        )}

        {/* Detail Stats Grid */}
        <div className="grid grid-cols-2 gap-2 mt-2 pt-3 border-t border-gray-700/50">
           <div className="flex flex-col items-center bg-black/20 rounded p-2 border border-white/5">
             <span className="text-[9px] text-gray-500 uppercase font-bold">Move Range</span>
             <span className="text-sm font-bold text-gray-200">{stats.moveRange}</span>
           </div>
           <div className="flex flex-col items-center bg-black/20 rounded p-2 border border-white/5">
             <span className="text-[9px] text-gray-500 uppercase font-bold">Attack Range</span>
             <span className="text-sm font-bold text-gray-200">{stats.attackRange}</span>
           </div>
        </div>
      </div>
    </div>
  );
};

export default CharacterCard;
