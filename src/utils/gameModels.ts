// Game data model utilities
import { 
  GameSession, 
  Player, 
  GameSettings, 
  WordEntry
} from '../types/game';
import { 
  validateGameSetup, 
  validateGameSettings, 
  createAIPlayers, 
  shuffleArray 
} from './gameValidation';

/**
 * Creates a new game session with validated parameters
 */
export function createGameSession(
  humanPlayers: Player[],
  settings: GameSettings
): GameSession {
  // Validate inputs
  const setupValidation = validateGameSetup(settings.totalPlayers, humanPlayers);
  if (!setupValidation.isValid) {
    throw new Error(`Invalid game setup: ${setupValidation.error}`);
  }

  const settingsValidation = validateGameSettings(settings);
  if (!settingsValidation.isValid) {
    throw new Error(`Invalid game settings: ${settingsValidation.error}`);
  }

  // Create AI players to fill remaining slots
  const aiPlayers = createAIPlayers(humanPlayers.length, settings.totalPlayers);
  
  // Combine and shuffle all players for random turn order
  const allPlayers = shuffleArray([...humanPlayers, ...aiPlayers]);

  // Create session
  const session: GameSession = {
    id: generateSessionId(),
    players: allPlayers,
    currentTurnIndex: 0,
    gamePhase: 'setup',
    wordHistory: [],
    startTime: new Date(),
    settings
  };

  return session;
}

/**
 * Creates a new player instance
 */
export function createPlayer(
  id: string,
  name: string,
  type: 'human' | 'ai' = 'human',
  persona?: 'studious' | 'gal' | 'oldman'
): Player {
  if (!id || !name) {
    throw new Error('Player must have id and name');
  }

  return {
    id,
    type,
    name,
    persona,
    isActive: true,
    isEliminated: false
  };
}

/**
 * Creates default game settings
 */
export function createDefaultGameSettings(totalPlayers: number = 3): GameSettings {
  if (totalPlayers < 2 || totalPlayers > 4) {
    throw new Error('Total players must be between 2 and 4');
  }

  const bpm = 70; // Middle of 60-80 range
  const animationSpeed = Math.floor(60000 / bpm); // Convert BPM to milliseconds per beat
  const turnTimeLimit = animationSpeed * 2; // 2 beats at specified BPM

  return {
    totalPlayers,
    turnTimeLimit,
    animationSpeed,
    enablePrefetching: true,
    maxRetries: 3
  };
}

/**
 * Creates a word entry for the game history
 */
export function createWordEntry(
  word: string,
  playerId: string,
  isValid: boolean = true,
  responseTime: number = 0
): WordEntry {
  if (!word || !playerId) {
    throw new Error('Word entry must have word and playerId');
  }

  return {
    word: word.trim(),
    playerId,
    timestamp: new Date(),
    isValid,
    responseTime
  };
}

/**
 * Gets the current active player from a session
 */
export function getCurrentPlayer(session: GameSession): Player | null {
  if (session.currentTurnIndex < 0 || session.currentTurnIndex >= session.players.length) {
    return null;
  }
  return session.players[session.currentTurnIndex];
}

/**
 * Gets all active (non-eliminated) players
 */
export function getActivePlayers(session: GameSession): Player[] {
  return session.players.filter(player => player.isActive && !player.isEliminated);
}

/**
 * Gets the previous word from game history
 */
export function getPreviousWord(session: GameSession): string | null {
  if (session.wordHistory.length === 0) {
    return null;
  }
  return session.wordHistory[session.wordHistory.length - 1].word;
}

/**
 * Checks if the game should end (only one player remaining)
 */
export function shouldGameEnd(session: GameSession): boolean {
  const activePlayers = getActivePlayers(session);
  return activePlayers.length <= 1;
}

/**
 * Gets the winner of the game (if any)
 */
export function getWinner(session: GameSession): Player | null {
  const activePlayers = getActivePlayers(session);
  return activePlayers.length === 1 ? activePlayers[0] : null;
}

/**
 * Generates a unique session ID
 */
function generateSessionId(): string {
  const timestamp = Date.now().toString(36);
  const randomStr = Math.random().toString(36).substring(2, 8);
  return `game-${timestamp}-${randomStr}`;
}

/**
 * Calculates timing for rhythm animations based on BPM
 */
export function calculateAnimationTiming(bpm: number): {
  beatDuration: number;
  sequenceDuration: number;
  turnDuration: number;
} {
  const beatDuration = Math.floor(60000 / bpm); // milliseconds per beat
  const sequenceDuration = beatDuration * 5; // 5 beats for full sequence
  const turnDuration = beatDuration * 2; // 2 beats for player response

  return {
    beatDuration,
    sequenceDuration,
    turnDuration
  };
}

/**
 * Validates if a word is acceptable (basic client-side validation)
 */
export function isValidWordInput(word: string): {
  isValid: boolean;
  error?: string;
} {
  if (!word || typeof word !== 'string') {
    return { isValid: false, error: 'Word is required' };
  }

  const trimmed = word.trim();
  if (trimmed.length === 0) {
    return { isValid: false, error: 'Word cannot be empty' };
  }

  if (trimmed.length > 50) {
    return { isValid: false, error: 'Word is too long (max 50 characters)' };
  }

  // Basic Japanese/English character check
  const validChars = /^[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FAF\u3400-\u4DBFa-zA-Z0-9\s-]+$/;
  if (!validChars.test(trimmed)) {
    return { isValid: false, error: 'Word contains invalid characters' };
  }

  return { isValid: true };
}