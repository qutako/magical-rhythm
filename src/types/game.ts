// Core game state interfaces based on design document

export type AIPersona = 'studious' | 'gal' | 'oldman';
export type PlayerType = 'human' | 'ai';
export type GamePhase = 'setup' | 'playing' | 'finished';

export interface Player {
  id: string;
  type: PlayerType;
  name: string;
  persona?: AIPersona;
  isActive: boolean;
  isEliminated: boolean;
  responseTime?: number;
}

export interface WordEntry {
  word: string;
  playerId: string;
  timestamp: Date;
  isValid: boolean;
  responseTime?: number;
  judgeReason?: string; // Explanation from judge
}

export interface GameSettings {
  totalPlayers: number;
  turnTimeLimit: number; // milliseconds
  animationSpeed: number; // milliseconds per beat (60-80 BPM = 750-1000ms)
  enablePrefetching: boolean;
  maxRetries: number;
}

export interface GameSession {
  id: string;
  players: Player[];
  currentTurnIndex: number;
  gamePhase: GamePhase;
  wordHistory: WordEntry[];
  startTime: Date;
  settings: GameSettings;
}

// Game state actions for reducer
export type GameAction =
  | { type: 'START_GAME'; payload: { players: Player[]; settings: GameSettings } }
  | { type: 'NEXT_TURN' }
  | { type: 'ELIMINATE_PLAYER'; payload: { playerId: string } }
  | { type: 'ADD_WORD'; payload: WordEntry }
  | { type: 'END_GAME'; payload: { winnerId: string } }
  | { type: 'CLEAR_ERROR' }
  | { type: 'RESET_GAME' }
  | { type: 'RECOVER_FROM_ERROR' };

// Game state for React Context
export interface GameState {
  session: GameSession | null;
  isLoading: boolean;
  error: string | null;
}