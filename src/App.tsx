/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Play, RotateCcw, Skull, Trophy, Heart, Zap, Shield, Crosshair } from 'lucide-react';

// --- Constants & Types ---

const CANVAS_WIDTH = 800;
const CANVAS_HEIGHT = 600;
const MAP_WIDTH = 2400;
const MAP_HEIGHT = 2400;
const PLAYER_SIZE = 20;
const ZOMBIE_SIZE = 20;
const BULLET_SIZE = 4;
const PLAYER_SPEED = 4;
const INITIAL_ZOMBIE_SPEED = 1.2;
const ZOMBIE_SPAWN_RATE = 1200; // ms
const BULLET_SPEED = 10;
const WAVE_TRANSITION_TIME = 3000; // ms
const POWERUP_SIZE = 16;
const POWERUP_DURATION = 8000; // 8 seconds

type Point = { x: number; y: number };

type PowerUpType = 'RAPID_FIRE' | 'SPREAD_SHOT' | 'SHIELD';
type WeaponType = 'PISTOL' | 'SHOTGUN' | 'MACHINE_GUN';

interface Weapon {
  type: WeaponType;
  name: string;
  fireRate: number;
  damage: number;
  bulletSpeed: number;
  color: string;
}

const WEAPONS: Record<WeaponType, Weapon> = {
  PISTOL: { type: 'PISTOL', name: 'Pistol', fireRate: 250, damage: 1, bulletSpeed: 10, color: '#facc15' },
  SHOTGUN: { type: 'SHOTGUN', name: 'Shotgun', fireRate: 800, damage: 1, bulletSpeed: 8, color: '#f97316' },
  MACHINE_GUN: { type: 'MACHINE_GUN', name: 'Machine Gun', fireRate: 100, damage: 0.5, bulletSpeed: 12, color: '#38bdf8' },
};

interface Entity extends Point {
  id: string;
  size: number;
  color: string;
}

interface Player extends Entity {
  hp: number;
  maxHp: number;
  lives: number;
  maxLives: number;
  invulnerableUntil: number;
}

interface Zombie extends Entity {
  speed: number;
  hp: number;
  maxHp: number;
  isBoss?: boolean;
  type: 'MELEE' | 'RANGED' | 'BOSS';
  lastShot?: number;
}

interface Bullet extends Entity {
  vx: number;
  vy: number;
  damage: number;
}

interface PowerUp extends Entity {
  type: PowerUpType;
  expiresAt: number; // When the powerup disappears from the ground
}

interface ActivePowerUp {
  type: PowerUpType;
  expiresAt: number; // When the effect wears off
}

interface GameState {
  player: Player;
  zombies: Zombie[];
  bullets: Bullet[];
  zombieBullets: Bullet[];
  powerUps: PowerUp[];
  activePowerUps: ActivePowerUp[];
  currentWeapon: WeaponType;
  score: number;
  startTime: number;
  isGameOver: boolean;
  isStarted: boolean;
  wave: number;
  zombiesToSpawn: number;
  zombiesSpawned: number;
  zombiesRemaining: number;
  isWaveTransitioning: boolean;
  waveTransitionTimer: number;
  isAutoAimEnabled: boolean;
  lastSpawnTime: number;
  isBossWave: boolean;
}

// --- Helper Functions ---

const distance = (p1: Point, p2: Point) => Math.sqrt((p1.x - p2.x) ** 2 + (p1.y - p2.y) ** 2);

const randomSpawnPoint = (playerX: number, playerY: number): Point => {
  const angle = Math.random() * Math.PI * 2;
  // Spawn between 300 and 500 pixels away from the player
  const distance = 300 + Math.random() * 200;
  
  const x = playerX + Math.cos(angle) * distance;
  const y = playerY + Math.sin(angle) * distance;
  
  return {
    x: Math.max(0, Math.min(MAP_WIDTH, x)),
    y: Math.max(0, Math.min(MAP_HEIGHT, y))
  };
};

// --- Main Component ---

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [gameState, setGameState] = useState<GameState>({
    player: { id: 'player', x: MAP_WIDTH / 2, y: MAP_HEIGHT / 2, size: PLAYER_SIZE, color: '#4ade80', hp: 100, maxHp: 100, lives: 3, maxLives: 3, invulnerableUntil: 0 },
    zombies: [],
    bullets: [],
    zombieBullets: [],
    powerUps: [],
    activePowerUps: [],
    currentWeapon: 'PISTOL',
    score: 0,
    startTime: 0,
    isGameOver: false,
    isStarted: false,
    wave: 0,
    zombiesToSpawn: 0,
    zombiesSpawned: 0,
    zombiesRemaining: 0,
    isWaveTransitioning: false,
    waveTransitionTimer: 0,
    isAutoAimEnabled: false,
    lastSpawnTime: 0,
    isBossWave: false,
  });

  const requestRef = useRef<number>(null);
  const keysPressed = useRef<Set<string>>(new Set());
  const lastShotTime = useRef<number>(0);

  const startGame = () => {
    setGameState(prev => ({
      ...prev,
      player: { id: 'player', x: MAP_WIDTH / 2, y: MAP_HEIGHT / 2, size: PLAYER_SIZE, color: '#4ade80', hp: 100, maxHp: 100, lives: 3, maxLives: 3, invulnerableUntil: 0 },
      zombies: [],
      bullets: [],
      zombieBullets: [],
      powerUps: [],
      activePowerUps: [],
      currentWeapon: 'PISTOL',
      score: 0,
      startTime: Date.now(),
      isGameOver: false,
      isStarted: true,
      wave: 1,
      zombiesToSpawn: 10,
      zombiesSpawned: 0,
      zombiesRemaining: 10,
      isWaveTransitioning: true,
      waveTransitionTimer: Date.now() + WAVE_TRANSITION_TIME,
      isAutoAimEnabled: prev.isAutoAimEnabled,
      lastSpawnTime: 0,
      isBossWave: false,
    }));
  };

  const toggleAutoAim = () => {
    setGameState(prev => ({ ...prev, isAutoAimEnabled: !prev.isAutoAimEnabled }));
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    keysPressed.current.add(e.code);
    if (e.code === 'Digit1') setGameState(prev => ({ ...prev, currentWeapon: 'PISTOL' }));
    if (e.code === 'Digit2') setGameState(prev => ({ ...prev, currentWeapon: 'SHOTGUN' }));
    if (e.code === 'Digit3') setGameState(prev => ({ ...prev, currentWeapon: 'MACHINE_GUN' }));
  };
  const handleKeyUp = (e: KeyboardEvent) => keysPressed.current.delete(e.code);

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!gameState.isStarted || gameState.isGameOver) return;

    const canvas = canvasRef.current;
    if (!canvas) return;

    const now = Date.now();
    const weapon = WEAPONS[gameState.currentWeapon];
    const hasRapidFire = gameState.activePowerUps.some(p => p.type === 'RAPID_FIRE');
    const fireRate = hasRapidFire ? weapon.fireRate / 2 : weapon.fireRate; // ms between shots

    if (now - lastShotTime.current < fireRate) return;
    lastShotTime.current = now;

    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const mouseX = (e.clientX - rect.left) * scaleX;
    const mouseY = (e.clientY - rect.top) * scaleY;

    // Adjust mouse coordinates based on camera position
    const cameraX = Math.max(0, Math.min(MAP_WIDTH - CANVAS_WIDTH, gameState.player.x - CANVAS_WIDTH / 2));
    const cameraY = Math.max(0, Math.min(MAP_HEIGHT - CANVAS_HEIGHT, gameState.player.y - CANVAS_HEIGHT / 2));
    
    let targetX = mouseX + cameraX;
    let targetY = mouseY + cameraY;

    if (gameState.isAutoAimEnabled && gameState.zombies.length > 0) {
      let nearestZombie = gameState.zombies[0];
      let minDistance = distance(gameState.player, nearestZombie);

      gameState.zombies.forEach(z => {
        const d = distance(gameState.player, z);
        if (d < minDistance) {
          minDistance = d;
          nearestZombie = z;
        }
      });

      targetX = nearestZombie.x;
      targetY = nearestZombie.y;
    }

    const angle = Math.atan2(targetY - gameState.player.y, targetX - gameState.player.x);
    const hasSpreadShot = gameState.activePowerUps.some(p => p.type === 'SPREAD_SHOT');
    
    const newBullets: Bullet[] = [];
    
    const createBullet = (angleOffset: number) => ({
      id: Math.random().toString(36).substr(2, 9),
      x: gameState.player.x,
      y: gameState.player.y,
      vx: Math.cos(angle + angleOffset) * weapon.bulletSpeed,
      vy: Math.sin(angle + angleOffset) * weapon.bulletSpeed,
      size: BULLET_SIZE,
      color: weapon.color,
      damage: weapon.damage,
    });

    if (weapon.type === 'SHOTGUN' || hasSpreadShot) {
      // 3 bullets spread out
      for (let i = -1; i <= 1; i++) {
        newBullets.push(createBullet(i * 0.2));
      }
    } else {
      // Single bullet
      newBullets.push(createBullet(0));
    }

    setGameState(prev => ({
      ...prev,
      bullets: [...prev.bullets, ...newBullets],
    }));
  };

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, []);

  const update = (time: number) => {
    if (!gameState.isStarted || gameState.isGameOver) return;

    setGameState(prev => {
      if (prev.isGameOver) return prev;

      // 1. Move Player
      let px = prev.player.x;
      let py = prev.player.y;
      if (keysPressed.current.has('KeyW') || keysPressed.current.has('ArrowUp')) py -= PLAYER_SPEED;
      if (keysPressed.current.has('KeyS') || keysPressed.current.has('ArrowDown')) py += PLAYER_SPEED;
      if (keysPressed.current.has('KeyA') || keysPressed.current.has('ArrowLeft')) px -= PLAYER_SPEED;
      if (keysPressed.current.has('KeyD') || keysPressed.current.has('ArrowRight')) px += PLAYER_SPEED;

      px = Math.max(PLAYER_SIZE / 2, Math.min(MAP_WIDTH - PLAYER_SIZE / 2, px));
      py = Math.max(PLAYER_SIZE / 2, Math.min(MAP_HEIGHT - PLAYER_SIZE / 2, py));

      const nextPlayer = { ...prev.player, x: px, y: py };

      // 2. Wave Logic & Spawning
      let nextWave = prev.wave;
      let nextZombiesSpawned = prev.zombiesSpawned;
      let nextZombiesToSpawn = prev.zombiesToSpawn;
      let nextZombiesRemaining = prev.zombiesRemaining;
      let nextIsWaveTransitioning = prev.isWaveTransitioning;
      let nextWaveTransitionTimer = prev.waveTransitionTimer;
      let nextLastSpawnTime = prev.lastSpawnTime;
      let nextIsBossWave = prev.isBossWave;
      let nextZombies = [...prev.zombies];
      let nextPowerUps = prev.powerUps.filter(p => time < p.expiresAt);
      let nextActivePowerUps = prev.activePowerUps.filter(p => time < p.expiresAt);

      if (nextIsWaveTransitioning) {
        if (Date.now() > nextWaveTransitionTimer) {
          nextIsWaveTransitioning = false;
        }
      } else {
        // Check if wave is cleared
        if (nextZombiesSpawned >= nextZombiesToSpawn && nextZombies.length === 0) {
          nextWave += 1;
          nextIsBossWave = nextWave % 5 === 0;
          nextZombiesToSpawn = nextIsBossWave ? 1 : 10;
          nextZombiesSpawned = 0;
          nextZombiesRemaining = nextZombiesToSpawn;
          nextIsWaveTransitioning = true;
          nextWaveTransitionTimer = Date.now() + WAVE_TRANSITION_TIME;
        }

        // Spawn Zombies if needed
        const difficultyMultiplier = 1 + (nextWave - 1) * 0.15;
        const spawnRate = ZOMBIE_SPAWN_RATE / difficultyMultiplier;

        if (
          nextZombiesSpawned < nextZombiesToSpawn &&
          time - nextLastSpawnTime > spawnRate
        ) {
          const spawnPos = randomSpawnPoint(prev.player.x, prev.player.y);
          
          if (nextIsBossWave) {
            const hp = 50 + (nextWave * 10);
            nextZombies.push({
              id: 'boss-' + Math.random().toString(36).substr(2, 9),
              ...spawnPos,
              size: 60,
              color: '#4c1d95',
              speed: INITIAL_ZOMBIE_SPEED * 0.7 * difficultyMultiplier,
              hp: hp,
              maxHp: hp,
              isBoss: true,
              type: 'BOSS',
            });
          } else {
            const isRanged = nextWave >= 3 && Math.random() < 0.3;
            const hp = Math.floor(1 + (nextWave - 1) / 3);
            nextZombies.push({
              id: Math.random().toString(36).substr(2, 9),
              ...spawnPos,
              size: ZOMBIE_SIZE,
              color: isRanged ? '#d97706' : (hp > 1 ? '#991b1b' : '#ef4444'),
              speed: INITIAL_ZOMBIE_SPEED * (isRanged ? 0.7 : (0.9 + Math.random() * 0.2)) * difficultyMultiplier,
              hp: isRanged ? Math.max(1, hp - 1) : hp,
              maxHp: isRanged ? Math.max(1, hp - 1) : hp,
              type: isRanged ? 'RANGED' : 'MELEE',
              lastShot: 0,
            });
          }
          nextZombiesSpawned += 1;
          nextLastSpawnTime = time;
        }
      }

      // 3. Move Zombies & Ranged Attacks
      let nextZombieBullets = [...prev.zombieBullets];
      nextZombies = nextZombies.map(z => {
        const distToPlayer = distance(z, nextPlayer);
        const angle = Math.atan2(nextPlayer.y - z.y, nextPlayer.x - z.x);
        
        let moveSpeed = z.speed;
        
        if (z.type === 'RANGED') {
          // Ranged zombies try to keep their distance
          if (distToPlayer < 300) {
            moveSpeed = -z.speed * 0.5; // Back away slowly
          } else if (distToPlayer > 400) {
            moveSpeed = z.speed; // Move closer
          } else {
            moveSpeed = 0; // Stay in range
          }

          // Shoot
          if (time - (z.lastShot || 0) > 2000 && distToPlayer < 500) {
            nextZombieBullets.push({
              id: Math.random().toString(36).substr(2, 9),
              x: z.x,
              y: z.y,
              vx: Math.cos(angle) * (BULLET_SPEED * 0.6),
              vy: Math.sin(angle) * (BULLET_SPEED * 0.6),
              size: 6,
              color: '#ef4444',
              damage: 10,
            });
            z.lastShot = time;
          }
        }

        return {
          ...z,
          x: Math.max(z.size / 2, Math.min(MAP_WIDTH - z.size / 2, z.x + Math.cos(angle) * moveSpeed)),
          y: Math.max(z.size / 2, Math.min(MAP_HEIGHT - z.size / 2, z.y + Math.sin(angle) * moveSpeed)),
        };
      });

      // 4. Move Bullets
      let nextBullets = prev.bullets
        .map(b => ({ ...b, x: b.x + b.vx, y: b.y + b.vy }))
        .filter(b => b.x > 0 && b.x < MAP_WIDTH && b.y > 0 && b.y < MAP_HEIGHT);
        
      nextZombieBullets = nextZombieBullets
        .map(b => ({ ...b, x: b.x + b.vx, y: b.y + b.vy }))
        .filter(b => b.x > 0 && b.x < MAP_WIDTH && b.y > 0 && b.y < MAP_HEIGHT);

      // 5. Collisions: Bullets vs Zombies
      const survivingZombies: Zombie[] = [];
      let nextScore = prev.score;
      
      nextZombies.forEach(z => {
        let isDead = false;
        for (let i = nextBullets.length - 1; i >= 0; i--) {
          const b = nextBullets[i];
          if (distance(z, b) < (z.size + b.size) / 2) {
            z.hp -= 1;
            nextBullets.splice(i, 1);
            if (z.hp <= 0) {
              isDead = true;
              nextScore += z.isBoss ? 500 : 10 * z.maxHp;
              nextZombiesRemaining -= 1;
              
              // Power-up drop logic (10% chance for normal, 100% for boss)
              if (z.isBoss || Math.random() < 0.1) {
                const types: PowerUpType[] = ['RAPID_FIRE', 'SPREAD_SHOT', 'SHIELD'];
                const randomType = types[Math.floor(Math.random() * types.length)];
                nextPowerUps.push({
                  id: Math.random().toString(36).substr(2, 9),
                  x: z.x,
                  y: z.y,
                  size: POWERUP_SIZE,
                  color: randomType === 'RAPID_FIRE' ? '#fbbf24' : randomType === 'SPREAD_SHOT' ? '#60a5fa' : '#34d399',
                  type: randomType,
                  expiresAt: time + 10000, // Stays on ground for 10s
                });
              }
            }
            break;
          }
        }
        if (!isDead) survivingZombies.push(z);
      });

      // 6. Collisions: Player vs PowerUps
      const survivingPowerUps: PowerUp[] = [];
      nextPowerUps.forEach(p => {
        if (distance(p, nextPlayer) < (p.size + nextPlayer.size) / 2) {
          // Collect power-up
          // Remove existing powerup of same type if it exists to refresh duration
          nextActivePowerUps = nextActivePowerUps.filter(ap => ap.type !== p.type);
          nextActivePowerUps.push({
            type: p.type,
            expiresAt: time + POWERUP_DURATION,
          });
          nextScore += 50; // Bonus points for collecting
        } else {
          survivingPowerUps.push(p);
        }
      });
      nextPowerUps = survivingPowerUps;

      // 7. Collisions: Zombies vs Player
      let nextIsGameOver = prev.isGameOver;
      const hasShield = nextActivePowerUps.some(p => p.type === 'SHIELD');
      
      if (Date.now() > nextPlayer.invulnerableUntil && !hasShield) {
        // Melee damage
        for (const z of survivingZombies) {
          if (distance(z, nextPlayer) < (z.size + nextPlayer.size) / 2) {
            nextPlayer.hp -= z.isBoss ? 40 : 20; // Take 20 damage per hit, 40 from boss
            nextPlayer.invulnerableUntil = Date.now() + 1000; // 1 second invulnerability
            break;
          }
        }
        
        // Ranged damage
        if (Date.now() > nextPlayer.invulnerableUntil) {
          for (let i = nextZombieBullets.length - 1; i >= 0; i--) {
            const b = nextZombieBullets[i];
            if (distance(b, nextPlayer) < (b.size + nextPlayer.size) / 2) {
              nextPlayer.hp -= b.damage;
              nextPlayer.invulnerableUntil = Date.now() + 1000;
              nextZombieBullets.splice(i, 1);
              break;
            }
          }
        }

        if (nextPlayer.hp <= 0) {
          nextPlayer.lives -= 1;
          if (nextPlayer.lives > 0) {
            nextPlayer.hp = nextPlayer.maxHp;
            nextPlayer.invulnerableUntil = Date.now() + 2000; // 2s invulnerability on respawn
          } else {
            nextPlayer.hp = 0;
            nextIsGameOver = true;
          }
        }
      }

      return {
        ...prev,
        player: nextPlayer,
        zombies: survivingZombies,
        bullets: nextBullets,
        zombieBullets: nextZombieBullets,
        powerUps: nextPowerUps,
        activePowerUps: nextActivePowerUps,
        score: nextScore,
        isGameOver: nextIsGameOver,
        wave: nextWave,
        zombiesToSpawn: nextZombiesToSpawn,
        zombiesSpawned: nextZombiesSpawned,
        zombiesRemaining: nextZombiesRemaining,
        isWaveTransitioning: nextIsWaveTransitioning,
        waveTransitionTimer: nextWaveTransitionTimer,
        lastSpawnTime: nextLastSpawnTime,
        isBossWave: nextIsBossWave,
      };
    });

    requestRef.current = requestAnimationFrame(update);
  };

  useEffect(() => {
    if (gameState.isStarted && !gameState.isGameOver) {
      requestRef.current = requestAnimationFrame(update);
    }
    return () => {
      if (requestRef.current) cancelAnimationFrame(requestRef.current);
    };
  }, [gameState.isStarted, gameState.isGameOver]);

  const activeBoss = gameState.zombies.find(z => z.isBoss);

  // Draw Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Clear
    ctx.fillStyle = '#111827';
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    const cameraX = Math.max(0, Math.min(MAP_WIDTH - CANVAS_WIDTH, gameState.player.x - CANVAS_WIDTH / 2));
    const cameraY = Math.max(0, Math.min(MAP_HEIGHT - CANVAS_HEIGHT, gameState.player.y - CANVAS_HEIGHT / 2));

    ctx.save();
    ctx.translate(-cameraX, -cameraY);

    // Draw Map Boundaries
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 4;
    ctx.strokeRect(0, 0, MAP_WIDTH, MAP_HEIGHT);

    // Draw Grid (Pixel style)
    ctx.strokeStyle = '#1f2937';
    ctx.lineWidth = 1;
    for (let x = 0; x <= MAP_WIDTH; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, MAP_HEIGHT);
      ctx.stroke();
    }
    for (let y = 0; y <= MAP_HEIGHT; y += 40) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(MAP_WIDTH, y);
      ctx.stroke();
    }

    // Draw Bullets
    gameState.bullets.forEach(b => {
      ctx.fillStyle = b.color;
      ctx.fillRect(b.x - b.size / 2, b.y - b.size / 2, b.size, b.size);
    });

    // Draw Zombie Bullets
    gameState.zombieBullets.forEach(b => {
      ctx.fillStyle = b.color;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.size, 0, Math.PI * 2);
      ctx.fill();
    });

    // Draw PowerUps
    gameState.powerUps.forEach(p => {
      ctx.fillStyle = p.color;
      // Pulsing effect
      const pulse = Math.sin(Date.now() / 150) * 2;
      const size = p.size + pulse;
      
      ctx.beginPath();
      // Draw a diamond shape for powerups
      ctx.moveTo(p.x, p.y - size / 2);
      ctx.lineTo(p.x + size / 2, p.y);
      ctx.lineTo(p.x, p.y + size / 2);
      ctx.lineTo(p.x - size / 2, p.y);
      ctx.closePath();
      ctx.fill();
      
      // Inner glow
      ctx.fillStyle = '#fff';
      ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
    });

    // Draw Zombies
    gameState.zombies.forEach(z => {
      // Body
      ctx.fillStyle = z.color;
      ctx.fillRect(z.x - z.size / 2, z.y - z.size / 2, z.size, z.size);
      
      // Health Bar for tough zombies
      if (z.maxHp > 1) {
        const barWidth = z.size * (z.isBoss ? 1.5 : 1);
        const barHeight = z.isBoss ? 6 : 3;
        const healthPercent = z.hp / z.maxHp;
        const yOffset = z.size / 2 + (z.isBoss ? 12 : 6);
        
        ctx.fillStyle = '#450a0a';
        ctx.fillRect(z.x - barWidth / 2, z.y - yOffset, barWidth, barHeight);
        ctx.fillStyle = z.isBoss ? '#a855f7' : '#ef4444';
        ctx.fillRect(z.x - barWidth / 2, z.y - yOffset, barWidth * healthPercent, barHeight);
      }

      // Eyes
      ctx.fillStyle = z.isBoss ? '#facc15' : '#fff';
      const eyeOffset = z.isBoss ? 12 : 6;
      const eyeSize = z.isBoss ? 8 : 4;
      ctx.fillRect(z.x - eyeOffset, z.y - eyeSize, eyeSize, eyeSize);
      ctx.fillRect(z.x + (eyeOffset - eyeSize), z.y - eyeSize, eyeSize, eyeSize);
    });

    // Draw Player
    const p = gameState.player;
    const isInvulnerable = Date.now() < p.invulnerableUntil;
    const hasShield = gameState.activePowerUps.some(pu => pu.type === 'SHIELD');
    
    if (!isInvulnerable || Math.floor(Date.now() / 100) % 2 === 0) {
      // Shield aura
      if (hasShield) {
        ctx.strokeStyle = '#34d399';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      // Eyes
      ctx.fillStyle = '#000';
      ctx.fillRect(p.x - 5, p.y - 3, 3, 3);
      ctx.fillRect(p.x + 2, p.y - 3, 3, 3);
    }

    ctx.restore();
  }, [gameState]);

  return (
    <div className="min-h-screen bg-black text-white font-pixel flex flex-col items-center justify-center p-4 overflow-hidden select-none">
      <div className="relative group">
        {/* Game Canvas */}
        <canvas
          ref={canvasRef}
          width={CANVAS_WIDTH}
          height={CANVAS_HEIGHT}
          onMouseDown={handleMouseDown}
          className="border-4 border-gray-800 rounded-lg shadow-2xl cursor-crosshair max-w-full h-auto"
          style={{ imageRendering: 'pixelated' }}
        />

        {/* Boss Health Bar */}
        {activeBoss && (
          <div className="absolute top-24 left-1/2 -translate-x-1/2 w-96 max-w-[80vw] text-center pointer-events-none z-10">
            <div className="text-purple-500 font-bold text-sm uppercase tracking-widest mb-2 drop-shadow-md">Mutated Abomination</div>
            <div className="h-4 bg-gray-900 border-2 border-purple-900 rounded-full overflow-hidden shadow-[0_0_15px_rgba(168,85,247,0.4)]">
              <div 
                className="h-full bg-purple-500 transition-all duration-200"
                style={{ width: `${(Math.max(0, activeBoss.hp) / activeBoss.maxHp) * 100}%` }}
              />
            </div>
          </div>
        )}

        {/* HUD */}
        {gameState.isStarted && !gameState.isGameOver && (
          <div className="absolute top-4 left-4 right-4 flex justify-between items-start pointer-events-none">
            <div className="flex flex-col gap-2">
              <div className="flex gap-4">
                <div className="bg-black/50 backdrop-blur-sm p-2 rounded border border-white/10">
                  <div className="text-[8px] text-gray-400 uppercase tracking-widest">Score</div>
                  <div className="text-xl font-bold text-green-400">{gameState.score.toString().padStart(6, '0')}</div>
                </div>
                <div className="bg-black/50 backdrop-blur-sm p-2 rounded border border-white/10">
                  <div className="text-[8px] text-gray-400 uppercase tracking-widest">Wave</div>
                  <div className="text-xl font-bold text-red-500 text-center">{gameState.wave}</div>
                </div>
                <div className="bg-black/50 backdrop-blur-sm p-2 rounded border border-white/10 hidden md:block">
                  <div className="text-[8px] text-gray-400 uppercase tracking-widest">Remaining</div>
                  <div className="text-xl font-bold text-orange-500 text-center">
                    {gameState.isWaveTransitioning ? 0 : gameState.zombiesRemaining}
                  </div>
                </div>
              </div>
              
              {/* Weapon Display */}
              <div className="bg-black/50 backdrop-blur-sm p-2 rounded border border-white/10 mt-2 flex items-center gap-2">
                <div className="text-[8px] text-gray-400 uppercase tracking-widest">Weapon</div>
                <div className="text-sm font-bold" style={{ color: WEAPONS[gameState.currentWeapon].color }}>
                  {WEAPONS[gameState.currentWeapon].name}
                </div>
                <div className="text-[8px] text-gray-500 ml-2">(Keys 1-3)</div>
              </div>
              
              {/* Active Power-ups Display */}
              <div className="flex gap-2 mt-2">
                <AnimatePresence>
                  {gameState.activePowerUps.map(pu => {
                    const timeLeft = Math.max(0, pu.expiresAt - Date.now());
                    const percentLeft = (timeLeft / POWERUP_DURATION) * 100;
                    
                    let Icon = Zap;
                    let colorClass = "text-yellow-400";
                    let bgClass = "bg-yellow-400";
                    
                    if (pu.type === 'SPREAD_SHOT') {
                      Icon = Crosshair;
                      colorClass = "text-blue-400";
                      bgClass = "bg-blue-400";
                    } else if (pu.type === 'SHIELD') {
                      Icon = Shield;
                      colorClass = "text-emerald-400";
                      bgClass = "bg-emerald-400";
                    }

                    return (
                      <motion.div
                        key={pu.type}
                        initial={{ opacity: 0, scale: 0.5, x: -20 }}
                        animate={{ opacity: 1, scale: 1, x: 0 }}
                        exit={{ opacity: 0, scale: 0.5 }}
                        className="bg-black/60 backdrop-blur-sm p-2 rounded border border-white/10 flex flex-col items-center gap-1 w-12"
                      >
                        <Icon className={`w-5 h-5 ${colorClass}`} />
                        <div className="w-full h-1 bg-gray-800 rounded overflow-hidden">
                          <div 
                            className={`h-full ${bgClass}`}
                            style={{ width: `${percentLeft}%` }}
                          />
                        </div>
                      </motion.div>
                    );
                  })}
                </AnimatePresence>
              </div>
            </div>
            <div className="flex flex-col items-end gap-2">
              <div className="bg-black/50 backdrop-blur-sm p-2 rounded border border-white/10 flex items-center gap-1">
                {Array.from({ length: gameState.player.maxLives }).map((_, i) => (
                  <Heart 
                    key={i} 
                    className={`w-5 h-5 ${i < gameState.player.lives ? 'text-red-500 fill-red-500' : 'text-gray-600 fill-gray-600'}`} 
                  />
                ))}
              </div>
              <div className="bg-black/50 backdrop-blur-sm p-2 rounded border border-white/10 w-32 md:w-48">
                <div className="flex justify-between text-[8px] text-gray-400 uppercase tracking-widest mb-1">
                  <span>Health</span>
                  <span>{Math.max(0, gameState.player.hp)} / {gameState.player.maxHp}</span>
                </div>
                <div className="h-2 bg-gray-800 rounded overflow-hidden">
                  <div 
                    className="h-full transition-all duration-300"
                    style={{ 
                      width: `${(Math.max(0, gameState.player.hp) / gameState.player.maxHp) * 100}%`,
                      backgroundColor: gameState.player.hp <= 30 ? '#ef4444' : '#22c55e'
                    }}
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Damage Flash */}
        <AnimatePresence>
          {gameState.isStarted && !gameState.isGameOver && Date.now() < gameState.player.invulnerableUntil && (
            <motion.div
              key={gameState.player.invulnerableUntil}
              initial={{ opacity: 0.5 }}
              animate={{ opacity: 0 }}
              transition={{ duration: 0.5 }}
              className="absolute inset-0 bg-red-600 pointer-events-none mix-blend-overlay"
            />
          )}
        </AnimatePresence>

        {/* Auto-Aim Toggle */}
        {gameState.isStarted && !gameState.isGameOver && (
          <div className="absolute bottom-4 left-4 pointer-events-auto">
            <button
              onClick={toggleAutoAim}
              className={`px-4 py-2 rounded border-2 transition-all flex items-center gap-2 text-[10px] uppercase tracking-widest ${
                gameState.isAutoAimEnabled 
                  ? 'bg-green-600 border-green-400 text-white shadow-[0_0_15px_rgba(34,197,94,0.5)]' 
                  : 'bg-gray-800 border-gray-600 text-gray-400'
              }`}
            >
              <div className={`w-3 h-3 rounded-full ${gameState.isAutoAimEnabled ? 'bg-white animate-pulse' : 'bg-gray-500'}`} />
              Auto-Aim: {gameState.isAutoAimEnabled ? 'ON' : 'OFF'}
            </button>
          </div>
        )}

        {/* Wave Notification */}
        <AnimatePresence>
          {gameState.isStarted && !gameState.isGameOver && gameState.isWaveTransitioning && (
            <motion.div
              initial={{ opacity: 0, scale: 0.5 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 1.5 }}
              className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none"
            >
              <motion.div 
                className="bg-black/60 backdrop-blur-md px-12 py-6 border-y-4 border-red-600 text-center"
                initial={{ width: 0 }}
                animate={{ width: 'auto' }}
              >
                <h2 className="text-4xl font-black text-white uppercase italic tracking-tighter">
                  Wave {gameState.wave}
                </h2>
                <p className="text-red-500 text-[10px] mt-2 tracking-[0.3em] font-bold">
                  {gameState.wave === 1 ? 'CLICK TO SHOOT' : gameState.isBossWave ? 'BOSS APPROACHING' : 'THE HORDE GROWS'}
                </p>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Start Screen */}
        <AnimatePresence>
          {!gameState.isStarted && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-black/80 backdrop-blur-md flex flex-col items-center justify-center rounded-lg"
            >
              <motion.h1 
                initial={{ y: -20 }}
                animate={{ y: 0 }}
                className="text-4xl md:text-6xl font-black text-red-600 mb-8 tracking-tighter uppercase italic text-center"
              >
                PIXEL ZOMBIES
              </motion.h1>
              <div className="space-y-4 text-center mb-12">
                <p className="text-gray-400 text-sm uppercase tracking-[0.3em]">Controls</p>
                <div className="flex gap-8 justify-center">
                  <div className="flex flex-col items-center">
                    <div className="bg-gray-800 p-2 rounded mb-1 text-xs">WASD</div>
                    <span className="text-[10px] text-gray-500">MOVE</span>
                  </div>
                  <div className="flex flex-col items-center">
                    <div className="bg-gray-800 p-2 rounded mb-1 text-xs">CLICK</div>
                    <span className="text-[10px] text-gray-500">SHOOT / AIM</span>
                  </div>
                </div>
              </div>
              <button
                onClick={startGame}
                className="group relative px-8 py-4 bg-red-600 hover:bg-red-500 transition-colors rounded-full flex items-center gap-3 overflow-hidden"
              >
                <Play className="w-6 h-6 fill-white" />
                <span className="text-xl font-bold uppercase tracking-widest">Start Survival</span>
                <motion.div 
                  className="absolute inset-0 bg-white/20 -translate-x-full group-hover:translate-x-full transition-transform duration-500"
                />
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Game Over Screen */}
        <AnimatePresence>
          {gameState.isGameOver && (
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              className="absolute inset-0 bg-red-950/90 backdrop-blur-xl flex flex-col items-center justify-center rounded-lg border-4 border-red-600"
            >
              <Skull className="w-24 h-24 text-red-600 mb-4 animate-bounce" />
              <h2 className="text-4xl md:text-5xl font-black text-white mb-2 uppercase italic">You Died</h2>
              <p className="text-red-300 mb-8 uppercase tracking-widest">The horde was too strong</p>
              
              <div className="grid grid-cols-2 gap-4 mb-12 w-full max-w-xs">
                <div className="bg-black/40 p-4 rounded text-center">
                  <div className="text-[10px] text-red-400 uppercase mb-1">Final Score</div>
                  <div className="text-2xl font-bold">{gameState.score}</div>
                </div>
                <div className="bg-black/40 p-4 rounded text-center">
                  <div className="text-[10px] text-red-400 uppercase mb-1">Time Survived</div>
                  <div className="text-2xl font-bold">
                    {Math.floor((Date.now() - gameState.startTime) / 1000)}s
                  </div>
                </div>
              </div>

              <button
                onClick={startGame}
                className="px-8 py-4 bg-white text-red-950 hover:bg-gray-200 transition-colors rounded-full flex items-center gap-3 font-bold uppercase tracking-widest"
              >
                <RotateCcw className="w-6 h-6" />
                Try Again
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Footer Info */}
      <div className="mt-8 flex gap-12 text-[10px] text-gray-600 uppercase tracking-[0.2em]">
        <div className="flex items-center gap-2">
          <Trophy className="w-3 h-3" />
          <span>High Score: {Math.max(gameState.score, 0)}</span>
        </div>
        <div>Version 1.0.0-BETA</div>
      </div>
    </div>
  );
}
