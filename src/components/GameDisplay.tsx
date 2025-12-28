import React, { useState } from 'react';
import { useGame } from '../contexts/GameContext';
import { Player, WordEntry } from '../types/game';
import './GameDisplay.css';

export interface GameDisplayProps {
  className?: string;
}

// Judge character component with speech bubble
const JudgeCharacter: React.FC<{ lastWord?: WordEntry }> = ({ lastWord }) => {
  if (!lastWord) return null;
  
  const reason = lastWord.judgeReason || (lastWord.isValid ? '関連あり！' : '関連なし...');
  
  return (
    <div className="judge-character">
      <div className="judge-avatar">👨‍⚖️</div>
      <div className={`judge-speech-bubble ${lastWord.isValid ? 'valid' : 'invalid'}`}>
        <span className="judge-verdict">{lastWord.isValid ? '✓' : '✗'}</span>
        <span className="judge-reason">{reason}</span>
      </div>
    </div>
  );
};

// Word entry with tooltip
const WordEntryWithTooltip: React.FC<{ 
  entry: WordEntry; 
  playerName: string;
}> = ({ entry, playerName }) => {
  const [showTooltip, setShowTooltip] = useState(false);
  
  return (
    <div 
      className={`word-entry ${!entry.isValid ? 'invalid-word' : ''}`}
      onMouseEnter={() => setShowTooltip(true)}
      onMouseLeave={() => setShowTooltip(false)}
    >
      <span className="word">{entry.word}</span>
      <span className="player-name">{playerName}</span>
      {showTooltip && entry.judgeReason && (
        <div className="word-tooltip">
          <span className="tooltip-verdict">{entry.isValid ? '✓' : '✗'}</span>
          {entry.judgeReason}
        </div>
      )}
    </div>
  );
};

export function GameDisplay({ className = '' }: GameDisplayProps) {
  const { 
    state, 
    currentPlayer, 
    activePlayers, 
    winner, 
    isGameActive 
  } = useGame();

  if (!state.session) {
    return (
      <div className={`game-display ${className}`} data-testid="game-display">
        <div className="game-status">
          <h2>No Active Game</h2>
          <p>Start a new game to begin playing!</p>
        </div>
      </div>
    );
  }

  const { session } = state;

  const renderPlayerStatus = (player: Player, index: number) => {
    const isCurrentPlayer = currentPlayer?.id === player.id;
    const isActive = !player.isEliminated;
    
    const playerClasses = [
      'player-status',
      isCurrentPlayer ? 'current-player' : '',
      isActive ? 'active-player' : 'eliminated-player',
      player.type === 'ai' ? 'ai-player' : 'human-player'
    ].filter(Boolean).join(' ');

    return (
      <div key={player.id} className={playerClasses}>
        <div className="player-info">
          <span className="player-name">{player.name}</span>
          <span className="player-type">
            {player.type === 'ai' ? `AI (${player.persona})` : 'Human'}
          </span>
        </div>
        <div className="player-indicators">
          {isCurrentPlayer && isGameActive && (
            <span className="current-turn-indicator">Current Turn</span>
          )}
          {player.isEliminated && (
            <span className="elimination-indicator">Eliminated</span>
          )}
          <span className="turn-order">#{index + 1}</span>
        </div>
      </div>
    );
  };

  const renderGameStatus = () => {
    if (session.gamePhase === 'finished') {
      return (
        <div className="game-status finished">
          <h2>Game Over!</h2>
          {winner && (
            <p className="winner-announcement">
              🎉 Winner: <strong>{winner.name}</strong> 🎉
            </p>
          )}
        </div>
      );
    }

    if (session.gamePhase === 'playing') {
      return (
        <div className="game-status playing">
          <h2>Game in Progress</h2>
          {currentPlayer && (
            <p className="current-turn-info">
              Current Turn: <strong>{currentPlayer.name}</strong>
              {currentPlayer.type === 'ai' && ` (${currentPlayer.persona})`}
            </p>
          )}
          <p className="active-players-count">
            Active Players: {activePlayers.length}
          </p>
        </div>
      );
    }

    return (
      <div className="game-status setup">
        <h2>Setting up game...</h2>
      </div>
    );
  };

  const renderWordHistory = () => {
    if (session.wordHistory.length === 0) {
      return (
        <div className="word-history empty">
          <h3>Word History</h3>
          <p>No words yet - game is just starting!</p>
        </div>
      );
    }

    const recentWords = session.wordHistory.slice(-5); // Show last 5 words
    const lastWord = session.wordHistory[session.wordHistory.length - 1];

    return (
      <div className="word-history">
        <h3>Recent Words</h3>
        <div className="word-list">
          {recentWords.map((entry) => {
            const player = session.players.find(p => p.id === entry.playerId);
            return (
              <WordEntryWithTooltip
                key={`${entry.playerId}-${entry.timestamp.getTime()}`}
                entry={entry}
                playerName={player?.name || 'Unknown'}
              />
            );
          })}
        </div>
        {session.wordHistory.length > 5 && (
          <p className="word-count">
            Showing last 5 of {session.wordHistory.length} words
          </p>
        )}
        
        {/* Judge character with speech bubble */}
        <JudgeCharacter lastWord={lastWord} />
      </div>
    );
  };

  return (
    <div className={`game-display ${className}`} data-testid="game-display">
      {renderGameStatus()}
      
      <div className="players-section">
        <div className="players-row">
          {session.players.map((player, index) => 
            renderPlayerStatus(player, index)
          )}
        </div>
      </div>

      {renderWordHistory()}

      {state.error && (
        <div className="error-display">
          <h4>Error</h4>
          <p>{state.error}</p>
        </div>
      )}
    </div>
  );
}