'use strict';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const overlay = document.getElementById('overlay');
const overlayKicker = document.getElementById('overlay-kicker');
const overlayTitle = document.getElementById('overlay-title');
const overlayText = document.getElementById('overlay-text');
const startButton = document.getElementById('start-button');

const WIDTH = canvas.width;
const HEIGHT = canvas.height;
const GROUND = HEIGHT - 72;
const GRAVITY = 1900;
const keys = new Set();
const buildings = Array.from({ length: 20 }, (_, index) => ({
  x: index * 54 - 30,
  width: 38 + (index * 37) % 38,
  height: 70 + (index * 83) % 170
}));

let state = 'menu';
let player;
let enemy;
let timer = 60;
let lastTime = performance.now();
let aiThink = 0;
let aiDirection = 0;
let announcement = null;
let wins = 0;

class Fighter {
  constructor(x, color, isPlayer) {
    this.x = x;
    this.y = GROUND;
    this.vx = 0;
    this.vy = 0;
    this.width = 54;
    this.height = 96;
    this.color = color;
    this.isPlayer = isPlayer;
    this.facing = isPlayer ? 1 : -1;
    this.health = 100;
    this.onGround = true;
    this.attack = null;
    this.attackCooldown = 0;
    this.hitStun = 0;
    this.flash = 0;
    this.walkTime = 0;
    this.speed = isPlayer ? 270 : 220;
  }

  get left() {
    return this.x - this.width / 2;
  }

  get right() {
    return this.x + this.width / 2;
  }

  get top() {
    return this.y - this.height;
  }

  get bottom() {
    return this.y;
  }
}

function resetFighters() {
  player = new Fighter(250, '#f59e0b', true);
  enemy = new Fighter(710, '#8b5cf6', false);
}

function showOverlay(kicker, title, text, buttonText) {
  overlayKicker.textContent = kicker;
  overlayTitle.textContent = title;
  overlayText.textContent = text;
  startButton.textContent = buttonText;
  overlay.classList.remove('hidden');
}

function hideOverlay() {
  overlay.classList.add('hidden');
}

function startGame() {
  resetFighters();
  timer = 60;
  aiThink = 0;
  aiDirection = 0;
  announcement = { text: 'ТЕНЬ: Я КОПИРУЮ ТВОИ ХОДЫ. ЧЕСТНО.', ttl: 2.8 };
  state = 'playing';
  keys.clear();
  hideOverlay();
}

function pauseGame() {
  if (state !== 'playing') {
    return;
  }
  state = 'paused';
  keys.clear();
  showOverlay('Тень тоже устала', 'Пауза', 'Она обещает не читать твои мысли во время паузы.', 'Продолжить');
}

function resumeGame() {
  if (state !== 'paused') {
    return;
  }
  state = 'playing';
  lastTime = performance.now();
  hideOverlay();
}

function endGame(result) {
  if (state !== 'playing') {
    return;
  }
  state = 'over';
  keys.clear();
  if (result === 'win') {
    wins += 1;
    showOverlay(`Побед: ${wins}`, 'ПОБЕДА! ТЕНЬ РАССЕРДИЛАСЬ', 'Тень требует реванш и извинения за слишком точную пародию.', 'Ещё раз');
  } else if (result === 'lose') {
    showOverlay('Тень уже в облаке', 'ТЕНЬ ПОБЕДИЛА', 'Она сохранила твой replay и поставила себе аватарку с короной.', 'Реванш');
  } else {
    showOverlay('Судья в шоке', 'НИЧЬЯ', 'Тень объявляет, что это её задумка. Серьёзно.', 'Ещё раз');
  }
}

function endByTime() {
  if (player.health > enemy.health) {
    endGame('win');
  } else if (enemy.health > player.health) {
    endGame('lose');
  } else {
    endGame('draw');
  }
}

function tryJump(fighter) {
  if (state === 'playing' && fighter.onGround && fighter.hitStun <= 0 && !fighter.attack) {
    fighter.vy = -650;
    fighter.onGround = false;
  }
}

function startAttack(fighter, type) {
  if (state !== 'playing' || fighter.attack || fighter.attackCooldown > 0 || fighter.hitStun > 0 || !fighter.onGround) {
    return;
  }
  const heavy = type === 'kick';
  fighter.attack = {
    type,
    time: 0,
    duration: heavy ? 0.56 : 0.38,
    hitAt: heavy ? 0.23 : 0.12,
    hitDone: false,
    damage: heavy ? 16 : 8,
    reach: heavy ? 104 : 80,
    knockback: heavy ? 370 : 190
  };
  fighter.attackCooldown = fighter.attack.duration + 0.08;
  fighter.vx = 0;
}

function intersects(a, b) {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

function resolveAttack(attacker, target) {
  const attack = attacker.attack;
  if (!attack || attack.hitDone) {
    return;
  }
  const hitbox = attacker.facing > 0 ? {
    left: attacker.x + 8,
    right: attacker.x + attack.reach,
    top: attacker.y - 88,
    bottom: attacker.y - 20
  } : {
    left: attacker.x - attack.reach,
    right: attacker.x - 8,
    top: attacker.y - 88,
    bottom: attacker.y - 20
  };
  if (!intersects(hitbox, target)) {
    return;
  }
  attack.hitDone = true;
  const damage = attacker.isPlayer ? attack.damage : Math.round(attack.damage * 0.75);
  target.health = Math.max(0, target.health - damage);
  target.hitStun = attack.type === 'kick' ? 0.34 : 0.22;
  target.vx = attacker.facing * attack.knockback;
  if (attack.type === 'kick') {
    target.vy = -260;
    target.onGround = false;
  }
  target.attack = null;
  target.flash = 0.16;
  if (attack.type === 'kick') {
    announcement = { text: 'МОЩНЫЙ ПАРОДИЙНЫЙ УДАР!', ttl: 1.2 };
  }
  if (target.health <= 0) {
    endGame(attacker.isPlayer ? 'win' : 'lose');
  }
}

function attackSwing(attack) {
  if (!attack) {
    return 0;
  }
  if (attack.time < attack.hitAt) {
    return attack.time / attack.hitAt;
  }
  if (attack.time < attack.hitAt + 0.1) {
    return 1;
  }
  const remaining = attack.duration - attack.hitAt - 0.1;
  return Math.max(0, 1 - (attack.time - attack.hitAt - 0.1) / remaining);
}

function updateFighter(fighter, other, dt, moveDirection) {
  fighter.attackCooldown = Math.max(0, fighter.attackCooldown - dt);
  fighter.hitStun = Math.max(0, fighter.hitStun - dt);
  fighter.flash = Math.max(0, fighter.flash - dt);

  if (fighter.attack) {
    fighter.attack.time += dt;
    if (!fighter.attack.hitDone && fighter.attack.time >= fighter.attack.hitAt) {
      resolveAttack(fighter, other);
    }
    if (fighter.attack && fighter.attack.time >= fighter.attack.duration) {
      fighter.attack = null;
    }
  }

  const canMove = fighter.hitStun <= 0 && !fighter.attack;
  if (canMove && moveDirection !== 0) {
    fighter.vx = moveDirection * fighter.speed;
    fighter.facing = moveDirection;
    fighter.walkTime += dt * 11;
  } else {
    const friction = fighter.onGround ? 0.0005 : 0.2;
    fighter.vx *= Math.pow(friction, dt);
  }

  fighter.vy += GRAVITY * dt;
  fighter.x += fighter.vx * dt;
  fighter.y += fighter.vy * dt;
  fighter.x = Math.max(40, Math.min(WIDTH - 40, fighter.x));

  if (fighter.y >= GROUND) {
    fighter.y = GROUND;
    fighter.vy = 0;
    fighter.onGround = true;
  } else {
    fighter.onGround = false;
  }
}

function playerDirection() {
  const left = keys.has('KeyA') || keys.has('ArrowLeft');
  const right = keys.has('KeyD') || keys.has('ArrowRight');
  return (right ? 1 : 0) - (left ? 1 : 0);
}

function updateEnemyAI(dt) {
  aiThink -= dt;
  const distance = player.x - enemy.x;
  const absoluteDistance = Math.abs(distance);

  if (enemy.hitStun <= 0 && !enemy.attack) {
    enemy.facing = distance >= 0 ? 1 : -1;
  }

  if (aiThink <= 0) {
    aiThink = 0.18 + Math.random() * 0.28;
    if (absoluteDistance < 104 && enemy.onGround && enemy.hitStun <= 0 && !enemy.attack) {
      if (Math.random() < 0.82) {
        startAttack(enemy, Math.random() < 0.72 ? 'punch' : 'kick');
      }
      aiDirection = Math.random() < 0.35 ? -Math.sign(distance) : 0;
    } else if (absoluteDistance > 86) {
      aiDirection = Math.sign(distance);
    } else {
      aiDirection = Math.random() < 0.5 ? 0 : -Math.sign(distance);
    }
    if (absoluteDistance < 190 && enemy.onGround && Math.random() < 0.055) {
      tryJump(enemy);
    }
  }

  if (enemy.attack || enemy.hitStun > 0) {
    aiDirection = 0;
  }
  return aiDirection;
}

function separateFighters() {
  const minimumDistance = player.width / 2 + enemy.width / 2;
  const distance = player.x - enemy.x;
  if (Math.abs(distance) < minimumDistance && Math.abs(player.y - enemy.y) < 70) {
    const direction = Math.sign(distance) || 1;
    const overlap = minimumDistance - Math.abs(distance);
    player.x += direction * overlap / 2;
    enemy.x -= direction * overlap / 2;
    player.x = Math.max(40, Math.min(WIDTH - 40, player.x));
    enemy.x = Math.max(40, Math.min(WIDTH - 40, enemy.x));
  }
}

function update(dt) {
  timer = Math.max(0, timer - dt);
  if (announcement) {
    announcement.ttl -= dt;
    if (announcement.ttl <= 0) {
      announcement = null;
    }
  }

  updateFighter(player, enemy, dt, playerDirection());
  updateFighter(enemy, player, dt, updateEnemyAI(dt));
  separateFighters();

  if (state === 'playing' && timer <= 0) {
    endByTime();
  }
}

function drawBackground() {
  const sky = ctx.createLinearGradient(0, 0, 0, HEIGHT);
  sky.addColorStop(0, '#171332');
  sky.addColorStop(0.65, '#312e81');
  sky.addColorStop(1, '#0f172a');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  ctx.fillStyle = '#fde68a';
  ctx.beginPath();
  ctx.arc(790, 105, 52, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#312e81';
  ctx.beginPath();
  ctx.arc(772, 94, 5, 0, Math.PI * 2);
  ctx.arc(808, 94, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#312e81';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(790, 112, 18, 0.15, Math.PI - 0.15);
  ctx.stroke();

  buildings.forEach((building, index) => {
    ctx.fillStyle = index % 2 ? '#11102a' : '#0c0b20';
    ctx.fillRect(building.x, GROUND - building.height, building.width, building.height);
    ctx.fillStyle = 'rgba(253, 230, 138, 0.35)';
    for (let y = GROUND - building.height + 18; y < GROUND - 15; y += 28) {
      for (let x = building.x + 10; x < building.x + building.width - 8; x += 20) {
        if ((x + y + index) % 3 === 0) {
          ctx.fillRect(x, y, 6, 8);
        }
      }
    }
  });

  ctx.fillStyle = '#090914';
  ctx.fillRect(0, GROUND, WIDTH, HEIGHT - GROUND);
  ctx.strokeStyle = 'rgba(139, 92, 246, 0.28)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, GROUND);
  ctx.lineTo(WIDTH, GROUND);
  ctx.stroke();
  for (let x = 0; x < WIDTH; x += 80) {
    ctx.beginPath();
    ctx.moveTo(WIDTH / 2, GROUND);
    ctx.lineTo(x, HEIGHT);
    ctx.stroke();
  }
  for (let y = GROUND + 20; y < HEIGHT; y += 20) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(WIDTH, y);
    ctx.stroke();
  }
}

function drawHealthBar(x, y, width, value, color, label, reverse = false) {
  ctx.fillStyle = 'rgba(2, 6, 23, 0.82)';
  ctx.fillRect(x - 4, y - 4, width + 8, 34);
  ctx.fillStyle = '#271b35';
  ctx.fillRect(x, y, width, 22);
  const fillWidth = width * Math.max(0, value) / 100;
  ctx.fillStyle = color;
  ctx.fillRect(reverse ? x + width - fillWidth : x, y, fillWidth, 22);
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.35)';
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y, width, 22);
  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 15px system-ui, sans-serif';
  ctx.textAlign = reverse ? 'right' : 'left';
  ctx.fillText(label, reverse ? x + width : x, y - 10);
  ctx.textAlign = 'left';
}

function drawFighter(fighter) {
  const swing = attackSwing(fighter.attack);
  const walking = fighter.onGround && Math.abs(fighter.vx) > 25;
  const step = walking ? Math.sin(fighter.walkTime) * 9 : 0;
  const heavyKick = fighter.attack && fighter.attack.type === 'kick' ? swing : 0;
  const punch = fighter.attack && fighter.attack.type === 'punch' ? swing : 0;

  ctx.save();
  ctx.translate(fighter.x, fighter.y);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
  ctx.beginPath();
  ctx.ellipse(0, 5, 36, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.scale(fighter.facing, 1);
  if (fighter.flash > 0) {
    ctx.globalAlpha = 0.55;
  }

  ctx.lineCap = 'round';
  ctx.strokeStyle = fighter.color;
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.moveTo(-8, -34);
  ctx.lineTo(-13 + step, 0);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(8, -34);
  if (heavyKick > 0) {
    ctx.lineTo(18 + heavyKick * 58, -24 - heavyKick * 12);
  } else {
    ctx.lineTo(13 - step, 0);
  }
  ctx.stroke();

  ctx.fillStyle = fighter.color;
  ctx.fillRect(-19, -70, 38, 40);
  ctx.fillStyle = 'rgba(9, 9, 20, 0.28)';
  ctx.fillRect(-19, -42, 38, 8);

  ctx.strokeStyle = fighter.color;
  ctx.lineWidth = 11;
  ctx.beginPath();
  ctx.moveTo(-12, -60);
  ctx.lineTo(-24 - step * 0.4, -34);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(12, -60);
  if (punch > 0) {
    ctx.lineTo(20 + punch * 52, -54);
  } else {
    ctx.lineTo(24 + step * 0.4, -34);
  }
  ctx.stroke();

  ctx.fillStyle = fighter.color;
  ctx.beginPath();
  ctx.arc(0, -84, 17, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(7, -87, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#090914';
  ctx.beginPath();
  ctx.arc(8, -87, 2, 0, Math.PI * 2);
  ctx.fill();

  if (!fighter.isPlayer) {
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(5, -77, 7, 0.1, Math.PI - 0.4);
    ctx.stroke();
  }

  ctx.restore();
}

function draw() {
  drawBackground();
  drawHealthBar(34, 42, 340, player.health, '#f59e0b', 'ГЕРОЙ');
  drawHealthBar(WIDTH - 374, 42, 340, enemy.health, '#8b5cf6', 'ТЕНЬ', true);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 34px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(String(Math.ceil(timer)).padStart(2, '0'), WIDTH / 2, 62);
  ctx.font = '700 12px system-ui, sans-serif';
  ctx.fillStyle = '#c4b5fd';
  ctx.fillText('ДО КОНЦА БОЯ', WIDTH / 2, 82);
  ctx.textAlign = 'left';

  drawFighter(player);
  drawFighter(enemy);

  if (announcement) {
    ctx.globalAlpha = Math.min(1, announcement.ttl * 2);
    ctx.fillStyle = 'rgba(9, 9, 20, 0.82)';
    ctx.fillRect(WIDTH / 2 - 260, 106, 520, 44);
    ctx.strokeStyle = 'rgba(196, 181, 253, 0.45)';
    ctx.strokeRect(WIDTH / 2 - 260, 106, 520, 44);
    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 17px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(announcement.text, WIDTH / 2, 134);
    ctx.textAlign = 'left';
    ctx.globalAlpha = 1;
  }
}

function frame(time) {
  const dt = Math.min(0.033, Math.max(0, (time - lastTime) / 1000));
  lastTime = time;
  if (state === 'playing') {
    update(dt);
  }
  draw();
  requestAnimationFrame(frame);
}

window.addEventListener('keydown', event => {
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'Space'].includes(event.code)) {
    event.preventDefault();
  }
  keys.add(event.code);
  if (event.repeat) {
    return;
  }
  if (event.code === 'KeyW' || event.code === 'ArrowUp') {
    tryJump(player);
  } else if (event.code === 'KeyJ') {
    startAttack(player, 'punch');
  } else if (event.code === 'KeyK') {
    startAttack(player, 'kick');
  } else if (event.code === 'KeyP') {
    if (state === 'playing') {
      pauseGame();
    } else if (state === 'paused') {
      resumeGame();
    }
  } else if (event.code === 'KeyR') {
    startGame();
  } else if (event.code === 'Enter' && (state === 'menu' || state === 'over')) {
    startGame();
  }
});

window.addEventListener('keyup', event => {
  keys.delete(event.code);
});

window.addEventListener('blur', () => {
  keys.clear();
  pauseGame();
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    pauseGame();
  }
});

startButton.addEventListener('click', () => {
  if (state === 'paused') {
    resumeGame();
  } else {
    startGame();
  }
});

document.querySelectorAll('[data-action]').forEach(button => {
  const action = button.dataset.action;
  const keyCode = action === 'left' ? 'ArrowLeft' : action === 'right' ? 'ArrowRight' : null;

  button.addEventListener('pointerdown', event => {
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    if (keyCode) {
      keys.add(keyCode);
    } else if (action === 'jump') {
      tryJump(player);
    } else if (action === 'punch') {
      startAttack(player, 'punch');
    } else if (action === 'heavy') {
      startAttack(player, 'kick');
    }
  });

  const release = () => {
    if (keyCode) {
      keys.delete(keyCode);
    }
  };
  button.addEventListener('pointerup', release);
  button.addEventListener('pointercancel', release);
});

resetFighters();
requestAnimationFrame(frame);
