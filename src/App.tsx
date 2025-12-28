import React, { useState, useEffect, useCallback } from 'react';
import { GameProvider, useGame } from './contexts/GameContext';
import { 
  GameDisplay, 
  PlayerInputForm, 
  AnimationEngine, 
  ErrorFeedback, 
  ErrorToast,
  Footer
} from './components';
import { Player, GameSettings, WordEntry } from './types/game';
import { errorHandler, GameError } from './utils/errorHandling';
import { apiClient } from './services/api';
import { prefetchingService } from './services/prefetchingService';
import './App.css';

// Game Rules Component
const GameRules: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  return (
    <div className="rules-modal-overlay" onClick={onClose}>
      <div className="rules-modal" onClick={(e) => e.stopPropagation()}>
        <h2>🎵 マジカル・リズム ルール</h2>
        <div className="rules-content">
          <h3>ゲームの流れ</h3>
          <ol>
            <li>最初のプレイヤーが「マジカル・リズム」と言います</li>
            <li>「バナナと言ったら○○」と、バナナから連想される言葉を言います</li>
            <li>次のプレイヤーは「○○と言ったら△△」と、前の言葉から連想される言葉を言います</li>
            <li>リズムに合わせて順番に続けていきます</li>
          </ol>
          
          <h3>アウトになる条件</h3>
          <ul>
            <li>❌ 前の言葉と関連のない言葉を言った場合</li>
            <li>❌ <strong>すでに使われた言葉を言った場合</strong></li>
            <li>❌ 制限時間内に答えられなかった場合</li>
          </ul>
          
          <h3>勝利条件</h3>
          <p>最後まで残ったプレイヤーの勝ち！</p>
        </div>
        <button className="rules-close-button" onClick={onClose}>
          閉じる
        </button>
      </div>
    </div>
  );
};

// Game setup component
const GameSetup: React.FC<{ onStartGame: (players: Player[], settings: GameSettings) => void }> = ({ onStartGame }) => {
  const [playerCount, setPlayerCount] = useState(3);
  const [humanPlayerName, setHumanPlayerName] = useState('');
  const [showRules, setShowRules] = useState(false);
  const handleStartGame = () => {
    const players: Player[] = [
      {
        id: 'human-1',
        name: humanPlayerName,
        type: 'human',
        isActive: true,
        isEliminated: false
      }
    ];

    // Add AI players based on count
    const aiPersonas: Array<{ id: string; name: string; persona: 'studious' | 'gal' | 'oldman' }> = [
      { id: 'ai-studious', name: 'ガリ勉くん', persona: 'studious' },
      { id: 'ai-gal', name: 'ギャルちゃん', persona: 'gal' },
      { id: 'ai-oldman', name: 'おじさん', persona: 'oldman' }
    ];

    for (let i = 1; i < playerCount; i++) {
      const aiPlayer = aiPersonas[i - 1];
      players.push({
        id: aiPlayer.id,
        name: aiPlayer.name,
        type: 'ai',
        persona: aiPlayer.persona,
        isActive: true,
        isEliminated: false
      });
    }

    const settings: GameSettings = {
      totalPlayers: playerCount,
      turnTimeLimit: 10000, // 10 seconds
      animationSpeed: 800, // 75 BPM (800ms per beat)
      enablePrefetching: true,
      maxRetries: 3
    };

    onStartGame(players, settings);
  };

  return (
    <div className="game-setup">
      <h1>マジカル・リズム</h1>
      <div className="setup-form">
        <div className="form-group">
          <label htmlFor="playerName">Your Name:</label>
          <input
            id="playerName"
            type="text"
            value={humanPlayerName}
            onChange={(e) => setHumanPlayerName(e.target.value)}
            maxLength={20}
          />
        </div>
        
        <div className="form-group">
          <label htmlFor="playerCount">Total Players:</label>
          <select
            id="playerCount"
            value={playerCount}
            onChange={(e) => setPlayerCount(Number(e.target.value))}
          >
            <option value={2}>2 Players</option>
            <option value={3}>3 Players</option>
            <option value={4}>4 Players</option>
          </select>
        </div>

        <button 
          className="rules-button"
          onClick={() => setShowRules(true)}
          type="button"
        >
          📖 ルールを見る
        </button>

        <button 
          className="start-button"
          onClick={handleStartGame}
          disabled={!humanPlayerName.trim()}
        >
          Start Game
        </button>
      </div>

      {showRules && <GameRules onClose={() => setShowRules(false)} />}
    </div>
  );
};

// Main game component
const GameMain: React.FC = () => {
  const { 
    state: gameState, 
    startGame, 
    nextTurn, 
    eliminatePlayer, 
    addWord,
    clearError,
    currentPlayer,
    isGameActive,
    startPrefetching,
    getPrefetchedResult,
    handleAIFailure,
    handleNetworkError,
    handleTimeoutError
  } = useGame();
  
  const [currentError, setCurrentError] = useState<GameError | null>(null);
  const [errorHistory, setErrorHistory] = useState<GameError[]>([]);
  const [isProcessingAI, setIsProcessingAI] = useState(false);
  const [isAnimationComplete, setIsAnimationComplete] = useState(false);
  const [animationKey, setAnimationKey] = useState(0); // Used to restart animation on turn change

  // Handle errors from game context
  useEffect(() => {
    if (gameState.error) {
      const error = errorHandler.createError(
        'UNKNOWN' as any,
        gameState.error,
        gameState.error
      );
      setCurrentError(error);
      setErrorHistory(prev => [...prev, error]);
    }
  }, [gameState.error]);

  // Restart animation when turn changes (new player's turn)
  useEffect(() => {
    if (currentPlayer && isGameActive) {
      setIsAnimationComplete(false);
      setAnimationKey(prev => prev + 1); // Force animation restart
    }
  }, [currentPlayer, isGameActive]);

  // Handle animation completion
  const handleAnimationComplete = useCallback(() => {
    setIsAnimationComplete(true);
  }, []);

  // Handle AI player turns
  const processAITurn = useCallback(async (player: Player, previousWord: string) => {
    if (!player.persona) {
      console.error('AI player missing persona:', player);
      eliminatePlayer(player.id);
      return;
    }

    setIsProcessingAI(true);
    
    // Get all used words for duplicate checking
    const usedWords = gameState.session?.wordHistory.map(w => w.word) || [];
    
    try {
      // Try to get prefetched result first
      let response = await getPrefetchedResult(player.id, previousWord);
      
      if (!response) {
        // No prefetched result, make direct API call with full word history
        response = await apiClient.callPlayerAgent({
          previousWord,
          persona: player.persona,
          gameContext: usedWords // Pass all used words to avoid duplicates
        });
      }

      if (response && response.word) {
        // Check for duplicate word (client-side check)
        if (usedWords.map(w => w.toLowerCase()).includes(response.word.toLowerCase())) {
          console.log(`AI ${player.name} used duplicate word: ${response.word}`);
          const wordEntry: WordEntry = {
            word: response.word,
            playerId: player.id,
            timestamp: new Date(),
            isValid: false,
            responseTime: response.responseTime
          };
          addWord(wordEntry);
          eliminatePlayer(player.id);
          return;
        }

        // Validate the AI's word with judge agent (pass full history)
        const judgeResponse = await apiClient.callJudgeAgent({
          previousWord,
          currentWord: response.word,
          context: usedWords
        });

        const wordEntry: WordEntry = {
          word: response.word,
          playerId: player.id,
          timestamp: new Date(),
          isValid: judgeResponse.isValid,
          responseTime: response.responseTime,
          judgeReason: judgeResponse.reason
        };

        addWord(wordEntry);

        if (!judgeResponse.isValid) {
          // Invalid word - eliminate player
          eliminatePlayer(player.id);
        } else {
          // Valid word - advance to next turn
          nextTurn();
        }
      } else {
        // AI failed to generate a word
        console.error('AI player failed to generate word:', player.id);
        eliminatePlayer(player.id);
      }
    } catch (error) {
      console.error('AI turn processing error:', error);
      handleAIFailure('player', error, { playerId: player.id, previousWord });
      eliminatePlayer(player.id);
    } finally {
      setIsProcessingAI(false);
    }
  }, [gameState.session, getPrefetchedResult, addWord, eliminatePlayer, nextTurn, handleAIFailure]);

  // Effect to handle AI turns automatically
  useEffect(() => {
    if (!isGameActive || !currentPlayer || currentPlayer.type !== 'ai' || isProcessingAI || !isAnimationComplete) {
      return;
    }

    const wordHistory = gameState.session?.wordHistory ?? [];
    const previousWord = wordHistory.length > 0 
      ? wordHistory[wordHistory.length - 1].word 
      : 'バナナ';

    // Small delay after animation completes before AI responds
    const timer = setTimeout(() => {
      processAITurn(currentPlayer, previousWord);
    }, 300);

    return () => clearTimeout(timer);
  }, [currentPlayer, isGameActive, isProcessingAI, isAnimationComplete, processAITurn, gameState.session?.wordHistory]);

  // Effect to start prefetching when words are added
  useEffect(() => {
    const wordHistory = gameState.session?.wordHistory;
    if (wordHistory && wordHistory.length > 0) {
      const lastWord = wordHistory[wordHistory.length - 1];
      startPrefetching(lastWord.word).catch(error => {
        console.warn('Prefetching failed:', error);
      });
    }
  }, [gameState.session, startPrefetching]);

  const handleStartGame = (players: Player[], settings: GameSettings) => {
    // Clear any existing cache
    prefetchingService.clearCache();
    startGame(players, settings);
  };

  const [isProcessingHuman, setIsProcessingHuman] = useState(false);

  const handleWordSubmit = async (word: string) => {
    if (!gameState.session || !currentPlayer || currentPlayer.type !== 'human' || isProcessingHuman) return;

    // Check for duplicate word (client-side check)
    const usedWords = gameState.session.wordHistory.map(w => w.word.toLowerCase());
    if (usedWords.includes(word.toLowerCase())) {
      const gameError = errorHandler.createError(
        'VALIDATION' as any,
        'Duplicate word',
        'この言葉はすでに使われています！'
      );
      setCurrentError(gameError);
      
      // Eliminate player for using duplicate word
      const wordEntry: WordEntry = {
        word,
        playerId: currentPlayer.id,
        timestamp: new Date(),
        isValid: false,
        responseTime: Date.now() - (gameState.session.startTime?.getTime() || 0),
        judgeReason: 'この言葉はすでに使われています'
      };
      addWord(wordEntry);
      eliminatePlayer(currentPlayer.id);
      return;
    }

    setIsProcessingHuman(true);
    
    try {
      // Validate the human player's word with judge agent
      const previousWord = gameState.session.wordHistory.length > 0 
        ? gameState.session.wordHistory[gameState.session.wordHistory.length - 1].word 
        : 'バナナ';

      console.log(`Judging word: "${word}" against previous: "${previousWord}"`);
      
      // Pass full word history to judge for duplicate checking
      const judgeResponse = await apiClient.callJudgeAgent({
        previousWord,
        currentWord: word,
        context: gameState.session.wordHistory.map(w => w.word)
      });

      console.log('Judge response:', judgeResponse);

      const wordEntry: WordEntry = {
        word,
        playerId: currentPlayer.id,
        timestamp: new Date(),
        isValid: judgeResponse.isValid,
        responseTime: Date.now() - (gameState.session.startTime?.getTime() || 0),
        judgeReason: judgeResponse.reason
      };

      addWord(wordEntry);

      if (!judgeResponse.isValid) {
        // Invalid word - eliminate player
        eliminatePlayer(currentPlayer.id);
      } else {
        // Valid word - advance to next turn
        nextTurn();
      }
    } catch (error) {
      console.error('Error processing human word submission:', error);
      handleNetworkError(error, { playerId: currentPlayer.id, word });
      
      // For network errors, we might want to give the player another chance
      // rather than eliminating them immediately
      const gameError = errorHandler.createError(
        'NETWORK' as any,
        error instanceof Error ? error.message : 'Network error',
        'Failed to validate your word. Please try again.'
      );
      setCurrentError(gameError);
    } finally {
      setIsProcessingHuman(false);
    }
  };

  const handleTimeout = () => {
    if (!currentPlayer) return;
    
    handleTimeoutError(gameState.session?.settings.turnTimeLimit || 10000, {
      playerId: currentPlayer.id,
      playerType: currentPlayer.type
    });
    
    eliminatePlayer(currentPlayer.id);
  };

  const handleErrorDismiss = () => {
    setCurrentError(null);
    clearError();
  };

  const handleErrorRetry = () => {
    // Implement retry logic based on error type
    setCurrentError(null);
    clearError();
  };

  const handleDismissToastError = (errorId: string) => {
    setErrorHistory(prev => prev.filter(error => error.id !== errorId));
  };

  // Show setup screen if no game session
  if (!gameState.session) {
    return <GameSetup onStartGame={handleStartGame} />;
  }

  // Show winner screen if game is finished
  if (gameState.session.gamePhase === 'finished') {
    const winner = gameState.session.players.find(p => !p.isEliminated);
    return (
      <div className="game-finished">
        <h1>Game Over!</h1>
        <h2>Winner: {winner?.name || 'Unknown'}</h2>
        <button onClick={() => window.location.reload()}>
          Play Again
        </button>
      </div>
    );
  }

  const previousWord = gameState.session.wordHistory.length > 0 
    ? gameState.session.wordHistory[gameState.session.wordHistory.length - 1].word 
    : 'バナナ';

  // currentWord will be filled in by the player - show empty during animation
  const currentWord = '';

  return (
    <div className="game-main">
      {/* Game Display - Players at top, horizontally */}
      <GameDisplay />

      {/* Animation Engine - below players */}
      <AnimationEngine
        key={animationKey}
        previousWord={previousWord}
        currentWord={currentWord}
        bpm={Math.round(60000 / gameState.session.settings.animationSpeed)} // Convert ms to BPM
        isPlaying={isGameActive && !isAnimationComplete}
        onAnimationComplete={handleAnimationComplete}
      />

      {/* Player Input Form - directly below animation, only show for human players AFTER animation completes */}
      {currentPlayer?.type === 'human' && !isProcessingHuman && isAnimationComplete && (
        <PlayerInputForm
          onSubmitWord={handleWordSubmit}
          turnTimeLimit={gameState.session.settings.turnTimeLimit}
          onPlayerTimeout={handleTimeout}
        />
      )}

      {/* Waiting for animation indicator for human players */}
      {currentPlayer?.type === 'human' && !isProcessingHuman && !isAnimationComplete && (
        <div className="waiting-for-animation">
          <div className="waiting-text">
            Wait for the rhythm...
          </div>
        </div>
      )}

      {/* Human Processing Indicator */}
      {currentPlayer?.type === 'human' && isProcessingHuman && (
        <div className="ai-processing">
          <div className="ai-thinking">
            Validating your word...
          </div>
        </div>
      )}

      {/* AI Processing Indicator */}
      {currentPlayer?.type === 'ai' && isProcessingAI && (
        <div className="ai-processing">
          <div className="ai-thinking">
            {currentPlayer.name} is thinking...
          </div>
        </div>
      )}

      {/* Error Feedback */}
      <ErrorFeedback
        error={currentError}
        onDismiss={handleErrorDismiss}
        onRetry={handleErrorRetry}
      />

      {/* Error Toast Notifications */}
      <ErrorToast
        errors={errorHistory}
        onDismissError={handleDismissToastError}
      />

      {/* Loading Indicator */}
      {(gameState.isLoading || isProcessingAI) && (
        <div className="loading-overlay" data-testid="loading-overlay">
          <div className="loading-spinner">
            {isProcessingAI ? 'AI Processing...' : 'Loading...'}
          </div>
        </div>
      )}
    </div>
  );
};

// Main App component with providers
const App: React.FC = () => {
  return (
    <GameProvider>
      <div className="App">
        <GameMain />
        <Footer />
      </div>
    </GameProvider>
  );
};

export default App;
