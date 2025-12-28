// Game state validation functions
import { GameSession, Player, GameSettings, GamePhase, AIPersona } from '../types/game';

/**
 * Validates game setup parameters
 */
export function validateGameSetup(totalPlayers: number, humanPlayers: Player[]): {
  isValid: boolean;
  error?: string;
} {
  // Check player count range
  if (totalPlayers < 2 || totalPlayers > 4) {
    return { isValid: false, error: 'Total players must be between 2 and 4' };
  }

  // Check human player count doesn't exceed total
  if (humanPlayers.length > totalPlayers) {
    return { isValid: false, error: 'Human players cannot exceed total player count' };
  }

  // Validate human player data
  for (const player of humanPlayers) {
    if (!player.id || !player.name) {
      return { isValid: false, error: 'All human players must have id and name' };
    }
    if (player.type !== 'human') {
      return { isValid: false, error: 'Human players must have type "human"' };
    }
  }

  return { isValid: true };
}

/**
 * Validates game settings
 */
export function validateGameSettings(settings: GameSettings): {
  isValid: boolean;
  error?: string;
} {
  if (settings.totalPlayers < 2 || settings.totalPlayers > 4) {
    return { isValid: false, error: 'Total players must be between 2 and 4' };
  }

  // Convert animationSpeed to BPM for validation (60000ms / animationSpeed = BPM)
  const bpm = Math.round(60000 / settings.animationSpeed);
  if (bpm < 60 || bpm > 80) {
    return { isValid: false, error: 'Animation speed must correspond to 60-80 BPM (750-1000ms)' };
  }

  if (settings.turnTimeLimit < 1000 || settings.turnTimeLimit > 5000) {
    return { isValid: false, error: 'Turn time limit must be between 1000ms and 5000ms' };
  }

  if (typeof settings.enablePrefetching !== 'boolean') {
    return { isValid: false, error: 'enablePrefetching must be a boolean' };
  }

  if (settings.maxRetries < 1 || settings.maxRetries > 10) {
    return { isValid: false, error: 'maxRetries must be between 1 and 10' };
  }

  return { isValid: true };
}

/**
 * Validates game state transitions
 */
export function validateGameStateTransition(
  currentPhase: GamePhase,
  targetPhase: GamePhase,
  session: GameSession
): {
  isValid: boolean;
  error?: string;
} {
  // Valid transitions
  const validTransitions: Record<GamePhase, GamePhase[]> = {
    setup: ['playing'],
    playing: ['finished'],
    finished: ['setup'] // Allow restart
  };

  if (!validTransitions[currentPhase].includes(targetPhase)) {
    return { 
      isValid: false, 
      error: `Invalid transition from ${currentPhase} to ${targetPhase}` 
    };
  }

  // Additional validation for specific transitions
  if (currentPhase === 'setup' && targetPhase === 'playing') {
    if (session.players.length < 2) {
      return { isValid: false, error: 'Need at least 2 players to start game' };
    }
    if (session.players.filter(p => p.isActive).length < 2) {
      return { isValid: false, error: 'Need at least 2 active players to start game' };
    }
  }

  if (currentPhase === 'playing' && targetPhase === 'finished') {
    const activePlayers = session.players.filter(p => p.isActive && !p.isEliminated);
    if (activePlayers.length > 1) {
      return { isValid: false, error: 'Game can only end when 1 or fewer players remain' };
    }
  }

  return { isValid: true };
}

/**
 * Validates player elimination
 */
export function validatePlayerElimination(
  playerId: string,
  session: GameSession
): {
  isValid: boolean;
  error?: string;
} {
  const player = session.players.find(p => p.id === playerId);
  
  if (!player) {
    return { isValid: false, error: 'Player not found in session' };
  }

  if (player.isEliminated) {
    return { isValid: false, error: 'Player is already eliminated' };
  }

  if (!player.isActive) {
    return { isValid: false, error: 'Player is not active' };
  }

  if (session.gamePhase !== 'playing') {
    return { isValid: false, error: 'Can only eliminate players during active game' };
  }

  return { isValid: true };
}

/**
 * Validates turn progression
 */
export function validateTurnProgression(session: GameSession): {
  isValid: boolean;
  error?: string;
  nextPlayerIndex?: number;
} {
  if (session.gamePhase !== 'playing') {
    return { isValid: false, error: 'Can only progress turns during active game' };
  }

  const activePlayers = session.players.filter(p => p.isActive && !p.isEliminated);
  
  if (activePlayers.length < 2) {
    return { isValid: false, error: 'Need at least 2 active players to continue' };
  }

  // Find next active player
  let nextIndex = (session.currentTurnIndex + 1) % session.players.length;
  let attempts = 0;
  
  while (attempts < session.players.length) {
    const nextPlayer = session.players[nextIndex];
    if (nextPlayer.isActive && !nextPlayer.isEliminated) {
      return { isValid: true, nextPlayerIndex: nextIndex };
    }
    nextIndex = (nextIndex + 1) % session.players.length;
    attempts++;
  }

  return { isValid: false, error: 'No valid next player found' };
}

/**
 * Creates AI players to fill remaining slots
 */
export function createAIPlayers(
  humanPlayerCount: number,
  totalPlayers: number
): Player[] {
  const aiCount = totalPlayers - humanPlayerCount;
  const personas: AIPersona[] = ['studious', 'gal', 'oldman'];
  const aiPlayers: Player[] = [];

  for (let i = 0; i < aiCount; i++) {
    const persona = personas[i % personas.length];
    const personaNames = {
      studious: 'ガリ勉くん',
      gal: 'ギャルちゃん',
      oldman: 'おじさん'
    };

    aiPlayers.push({
      id: `ai-${persona}-${i}`,
      type: 'ai',
      name: personaNames[persona],
      persona,
      isActive: true,
      isEliminated: false
    });
  }

  return aiPlayers;
}

/**
 * Shuffles array using Fisher-Yates algorithm
 */
export function shuffleArray<T>(array: T[]): T[] {
  const shuffled = [...array];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}