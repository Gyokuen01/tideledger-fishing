// Tideledger — One Cast at Dusk
// A complete fishing game in one canvas: charge a cast, read the nibbles,
// hook on the bite, then fight the fish's run-and-rest rhythm while the
// day's ledger prices every catch on the right-hand board.
//
// Controls: hold SPACE / mouse to charge, release to cast. Press again the
// instant the fish bites. Hold to reel while it rests, ease off while it
// runs, lean with A/D against its veer. 1/2/3 change spot, B opens the
// shop, M mutes, H shows help.

import { SPECIES, RARITY, SPOTS, WATCHES, BAITS, GEAR, ORDER_GIVERS, CATCH_QUIPS, ESCAPE_QUIPS } from "./data.js";
import { ensureAudio, toggleMute, isMuted, sfx } from "./audio.js";

const W = 1280, H = 720;
const SCENE_W = 916;              // the water; the ledger board takes the rest
const WATER_Y = 438;              // surface line
const DOCK_X = 148;               // where the fisher stands
const DOCK_Y = 442;

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

// ---------- seeded randomness (screenshot staging + reproducible days) ----
const params = new URLSearchParams(location.search);
const SHOT = params.get("shot") ? parseInt(params.get("shot"), 10) : 0;
let seed = params.get("seed") ? parseInt(params.get("seed"), 10) : (Date.now() % 2147483647);
function rnd() {
  seed = (seed * 48271) % 2147483647;
  return (seed - 1) / 2147483646;
}
const rr = (a, b) => a + rnd() * (b - a);
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

function hexLerp(h1, h2, t) {
  const p = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const a = p(h1), b = p(h2);
  return `rgb(${a.map((v, i) => Math.round(lerp(v, b[i], t))).join(",")})`;
}

// ---------- game state ----------------------------------------------------
const S = {
  mode: "idle",            // idle | charging | casting | waiting | bite | fighting | caught | dayend
  t: 0,                    // global clock (seconds)
  day: 1,
  dayTime: 0.04,           // 0..1 across Dawn, Noon, Dusk, Night
  spot: 1,
  coins: 24,
  lifetimeCoins: 0,
  catches: [],             // today's ledger entries
  totalCatches: 0,
  bestKg: 0,
  bait: 0,
  baitStock: [Infinity, 4, 0, 0],
  gear: { line: 0, reel: 0, rod: 0 },
  order: null,
  orderDone: false,
  shopOpen: false,
  helpOpen: false,
  message: "Hold SPACE to charge your cast — release to throw.",
  messageUntil: 0,
  banner: "",
  bannerUntil: 0,
  power: 0, powerDir: 1,
  bobber: null,            // {x, y, vx, vy, landed}
  shadows: [],
  nibbleAt: 0, biteAt: 0, biteWindow: 0,
  fish: null,              // the hooked fish and the fight
  lastCatch: null,
  streak: 0,
  perfectHooks: 0,
  escaped: 0,
  particles: [],
  ripples: [],
  floaters: [],            // rising "+12c" texts
  clickZones: [],
  keys: {},
  mouseDown: false,
  reelClickAt: 0,
  gullAt: 6,
  shake: 0,
};

function watchIndex() { return clamp(Math.floor(S.dayTime * 4), 0, 3); }
function watchBlend() {
  const x = S.dayTime * 4;
  const i = clamp(Math.floor(x), 0, 3);
  const f = clamp(x - i, 0, 1);
  const a = WATCHES[i], b = WATCHES[Math.min(3, i + 1)];
  // Hold each watch's palette, then cross-fade in its last quarter.
  const t = f < 0.72 ? 0 : (f - 0.72) / 0.28;
  return {
    name: a.name,
    skyTop: hexLerp(a.skyTop, b.skyTop, t),
    skyLow: hexLerp(a.skyLow, b.skyLow, t),
    sun: hexLerp(a.sun, b.sun, t),
    sunY: lerp(a.sunY, b.sunY, t),
    glow: lerp(a.glow, b.glow, t),
    tint: t > 0.5 ? b.tint : a.tint,
  };
}

function newOrder() {
  const o = pick(ORDER_GIVERS);
  S.order = { ...o, got: 0 };
  S.orderDone = false;
}
newOrder();

function say(text, seconds) {
  S.message = text;
  S.messageUntil = S.t + (seconds || 4);
}
function banner(text, seconds) {
  S.banner = text;
  S.bannerUntil = S.t + (seconds || 2.4);
}

function dayValue() { return S.catches.reduce((sum, c) => sum + c.value, 0); }

// ---------- species rolling ------------------------------------------------
function rollSpecies(castZone) {
  const spot = SPOTS[S.spot];
  const hour = watchIndex();
  const bait = BAITS[S.bait];
  const pool = [];
  for (const sp of SPECIES) {
    if (!sp.spots.includes(S.spot)) continue;
    let w = RARITY[sp.rarity].weight;
    if (sp.hours.includes(hour)) w *= 1.9; else w *= 0.45;
    if (sp.rarity >= 2) w *= bait.rare;
    if (castZone === 2) w *= sp.rarity >= 2 ? 1.8 : 0.75;   // far cast, deep fish
    if (castZone === 0) w *= sp.rarity >= 2 ? 0.5 : 1.3;    // short cast, shallows
    pool.push({ sp, w });
  }
  let total = pool.reduce((s, p) => s + p.w, 0);
  let roll = rnd() * total;
  let chosen = pool[0].sp;
  for (const p of pool) { roll -= p.w; if (roll <= 0) { chosen = p.sp; break; } }
  const sizeT = Math.pow(rnd(), 1.6);                        // big ones are rare
  const kg = lerp(chosen.kg[0], chosen.kg[1], sizeT) * spot.sizeBonus;
  const stars = sizeT > 0.92 ? 3 : sizeT > 0.72 ? 2 : sizeT > 0.45 ? 1 : 0;
  const value = Math.max(1, Math.round(chosen.base * (0.55 + sizeT * 1.5) * (1 + stars * 0.25)));
  return { sp: chosen, kg, stars, value, sizeT };
}

// ---------- flow ------------------------------------------------------------
function startCharge() {
  if (S.mode !== "idle" || S.shopOpen || S.helpOpen) return;
  ensureAudio();
  S.mode = "charging";
  S.power = 0;
  S.powerDir = 1;
}

function releaseCast() {
  if (S.mode !== "charging") return;
  const p = S.power;
  const zone = p < 0.38 ? 0 : p < 0.75 ? 1 : 2;
  const targetX = lerp(360, 860, p) + rr(-14, 14);
  S.bobber = {
    x: rodTip().x, y: rodTip().y,
    vx: (targetX - rodTip().x) / 0.95,
    vy: -330 - p * 130,
    landed: false, zone, power: p, dip: 0,
  };
  S.mode = "casting";
  if (S.baitStock[S.bait] !== Infinity) {
    S.baitStock[S.bait]--;
    if (S.baitStock[S.bait] <= 0) {
      const gone = BAITS[S.bait].name;
      S.bait = 0;
      say(`That was the last ${gone} — back to bread crumb.`, 3);
    }
  }
  sfx.cast();
  say(zone === 2 ? "A long cast into the deep water…" : zone === 0 ? "A short cast among the reeds…" : "Out it goes…", 2.5);
}

function landBobber() {
  const b = S.bobber;
  b.landed = true;
  b.y = WATER_Y;
  b.vx = 0; b.vy = 0;
  S.mode = "waiting";
  splash(b.x, WATER_Y, 16, 1);
  ripple(b.x, WATER_Y, 46);
  sfx.splash();
  const spot = SPOTS[S.spot];
  const wait = rr(2.2, 5.2) / (spot.biteRate * BAITS[S.bait].bite);
  S.biteAt = S.t + wait;
  S.nibbleAt = S.t + wait * rr(0.3, 0.6);
  S.shadows = [];
  const n = 3 + Math.floor(rnd() * 3);
  for (let i = 0; i < n; i++) {
    S.shadows.push({
      x: rr(320, 900), y: WATER_Y + rr(36, 190),
      dir: rnd() < 0.5 ? -1 : 1, speed: rr(14, 38),
      size: rr(0.6, 1.5), phase: rr(0, 6.28), curious: rnd() < 0.65,
    });
  }
}

function startBite() {
  S.mode = "bite";
  S.biteWindow = S.t + 0.95;
  if (S.bobber) S.bobber.dip = 1;
  splash(S.bobber.x, WATER_Y, 10, 0.7);
  ripple(S.bobber.x, WATER_Y, 34);
  sfx.bite();
  say("IT BITES — press SPACE / click NOW!", 1.2);
}

function hookFish() {
  const perfect = S.t < S.biteWindow - 0.6;
  const rolled = rollSpecies(S.bobber ? S.bobber.zone : 1);
  const dist = lerp(16, 44, S.bobber ? S.bobber.power : 0.5) * (0.8 + SPOTS[S.spot].depth * 0.45);
  S.fish = {
    ...rolled,
    dist, startDist: dist,
    tension: 18,
    state: "rest",           // rest | warn | run
    stateUntil: S.t + rr(1.2, 2.2),
    veer: 0,                 // -1 left, 0, 1 right
    x: S.bobber ? S.bobber.x : 620,
    leap: 0, leapV: 0,
    perfect,
  };
  S.mode = "fighting";
  if (perfect) { S.perfectHooks++; banner("PERFECT HOOK!", 1.4); }
  sfx.hook();
  say(`Hooked — something ${rolled.sp.rarity >= 3 ? "heavy and rare" : rolled.sp.rarity >= 2 ? "strong" : "lively"}! Reel while it rests.`, 3.5);
}

function missBite() {
  S.mode = "idle";
  S.bobber = null;
  S.streak = 0;
  say("Too slow — it spat the hook and left. Cast again.", 3);
  sfx.escape();
}

function landFish() {
  const f = S.fish;
  const entry = {
    name: f.sp.name, id: f.sp.id, rarity: f.sp.rarity,
    kg: f.kg, stars: f.stars, value: f.value,
    spot: SPOTS[S.spot].name, watch: WATCHES[watchIndex()].name,
    color: f.sp.body, fin: f.sp.fin, belly: f.sp.belly,
  };
  S.catches.push(entry);
  S.totalCatches++;
  S.bestKg = Math.max(S.bestKg, f.kg);
  S.coins += f.value;
  S.lifetimeCoins += f.value;
  S.streak++;
  S.lastCatch = entry;
  S.mode = "caught";
  S.fish = null;
  S.bobber = null;
  splash(DOCK_X + 70, WATER_Y, 26, 1.4);
  floater(DOCK_X + 120, WATER_Y - 130, `+${f.value} coins`, "#ffd970", 30);
  sfx.catchIt(f.sp.rarity);
  setTimeout(() => sfx.coin(), 260);
  say(`${f.sp.name}, ${f.kg.toFixed(2)} kg — ${pick(CATCH_QUIPS)}`, 4);
  if (S.order && !S.orderDone && f.sp.id === S.order.want) {
    S.order.got++;
    if (S.order.got >= S.order.n) {
      S.orderDone = true;
      S.coins += S.order.bonus;
      S.lifetimeCoins += S.order.bonus;
      banner(`ORDER COMPLETE  +${S.order.bonus} coins`, 3);
      floater(458, 210, `+${S.order.bonus} order bonus`, "#9fe8a9", 26);
      sfx.order();
    } else {
      say(`Order progress: ${S.order.got}/${S.order.n} ${f.sp.name} for ${S.order.who}.`, 4);
    }
  }
}

function loseFish(reason) {
  S.escaped++;
  S.streak = 0;
  S.mode = "idle";
  S.fish = null;
  S.bobber = null;
  S.shake = 6;
  if (reason === "snap") { sfx.snap(); banner("THE LINE SNAPPED!", 2); say("Too much tension while it ran. Ease off next time.", 4); }
  else { sfx.escape(); banner("IT GOT AWAY…", 2); say(pick(ESCAPE_QUIPS), 4); }
}

function endDay() {
  S.mode = "dayend";
  sfx.bell();
}

function nextDay() {
  S.day++;
  S.dayTime = 0.04;
  S.catches = [];
  S.mode = "idle";
  S.bobber = null;
  S.fish = null;
  newOrder();
  banner(`DAY ${S.day}`, 2.2);
  say("A new day on the water. The ledger is blank, the fish are not.", 4);
}

// ---------- effects ---------------------------------------------------------
function splash(x, y, n, power) {
  for (let i = 0; i < n; i++) {
    S.particles.push({
      x: x + rr(-8, 8), y,
      vx: rr(-70, 70) * power, vy: rr(-190, -40) * power,
      life: rr(0.35, 0.8), age: 0, r: rr(1.5, 3.6),
      color: "rgba(230,246,255,0.9)",
    });
  }
}
function ripple(x, y, maxR) {
  S.ripples.push({ x, y, r: 4, maxR, age: 0 });
}
function floater(x, y, text, color, size) {
  S.floaters.push({ x, y, text, color, size: size || 22, age: 0 });
}

// ---------- update ----------------------------------------------------------
function rodTip() {
  let bend = 0;
  if (S.mode === "charging") bend = S.power * 26;
  if (S.mode === "fighting" && S.fish) bend = 18 + S.fish.tension * 0.55;
  if (S.mode === "bite") bend = 30;
  return { x: DOCK_X + 128 - bend * 0.55, y: DOCK_Y - 168 + bend };
}

function update(dt) {
  S.t += dt;
  if (!SHOT) {
    S.dayTime += dt / 300;                 // a full day in five minutes
    if (S.dayTime >= 1 && S.mode !== "dayend") { S.dayTime = 1; endDay(); }
  }
  if (S.shake > 0) S.shake = Math.max(0, S.shake - dt * 14);

  // ambient life
  if (S.t > S.gullAt) { S.gullAt = S.t + rr(7, 16); if (watchIndex() < 3) sfx.gull(); }
  for (const p of S.particles) { p.age += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 520 * dt; }
  S.particles = S.particles.filter((p) => p.age < p.life);
  for (const r of S.ripples) { r.age += dt; r.r = lerp(4, r.maxR, clamp(r.age / 1.4, 0, 1)); }
  S.ripples = S.ripples.filter((r) => r.age < 1.4);
  for (const f of S.floaters) { f.age += dt; f.y -= dt * 42; }
  S.floaters = S.floaters.filter((f) => f.age < 1.9);
  if (rnd() < dt * 2.2) ripple(rr(300, 900), WATER_Y + rr(2, 26), rr(18, 40));

  for (const sh of S.shadows) {
    sh.phase += dt * 6;
    if ((S.mode === "waiting" || S.mode === "bite") && sh.curious && S.bobber) {
      const tx = S.bobber.x + Math.sin(S.t * 0.9 + sh.phase) * 46;
      sh.x += clamp(tx - sh.x, -1, 1) * sh.speed * 1.7 * dt;
      sh.y += ((WATER_Y + 52 + Math.sin(sh.phase) * 12) - sh.y) * dt * 1.4;
    } else {
      sh.x += sh.dir * sh.speed * dt;
      if (sh.x < 280 || sh.x > 905) sh.dir *= -1;
    }
  }

  if (SHOT) return;   // staged frames hold their pose; only ambience moves

  const held = S.keys[" "] || S.mouseDown;

  if (S.mode === "charging") {
    S.power += S.powerDir * dt * 0.85;
    if (S.power >= 1) { S.power = 1; S.powerDir = -1; }
    if (S.power <= 0) { S.power = 0; S.powerDir = 1; }
  }

  if (S.mode === "casting" && S.bobber) {
    const b = S.bobber;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.vy += 620 * dt;
    if (b.y >= WATER_Y && b.vy > 0) landBobber();
  }

  if (S.mode === "waiting") {
    if (S.t >= S.nibbleAt && S.nibbleAt > 0) {
      S.nibbleAt = S.t + rr(0.8, 1.8);
      if (S.bobber) { S.bobber.dip = 0.55; ripple(S.bobber.x, WATER_Y, 22); sfx.plip(); }
      if (S.t < S.biteAt - 0.4) say("A nibble… not yet. Wait for the plunge.", 1.6);
    }
    if (S.t >= S.biteAt) startBite();
  }

  if (S.mode === "bite" && S.t > S.biteWindow) missBite();
  if (S.bobber && S.bobber.dip > 0) S.bobber.dip = Math.max(0, S.bobber.dip - dt * 2.2);

  if (S.mode === "fighting" && S.fish) updateFight(dt, held);
}

function updateFight(dt, held) {
  const f = S.fish;
  const sp = f.sp;
  const lineStrength = 1 + S.gear.line * 0.35;
  const reelSpeed = 1 + S.gear.reel * 0.3;
  const rodSoft = 1 - S.gear.rod * 0.2;

  // run / warn / rest rhythm — the heart of the fight
  if (S.t >= f.stateUntil) {
    if (f.state === "rest") {
      f.state = "warn";
      f.stateUntil = S.t + 0.65;
      f.veer = pick([-1, 0, 1]);
      say("It's gathering itself — about to RUN…", 1.4);
    } else if (f.state === "warn") {
      f.state = "run";
      f.stateUntil = S.t + rr(1.1, 2.0) * (0.7 + sp.fight * 0.5);
      f.leapV = rr(240, 360);
      splash(f.x, WATER_Y, 18, 1.2);
      sfx.splash();
      say("IT'S RUNNING — ease off the reel!", 1.6);
    } else {
      f.state = "rest";
      f.stateUntil = S.t + rr(1.6, 2.8);
      f.veer = 0;
      say("It tires — REEL! Hold SPACE / mouse.", 1.8);
    }
  }

  const lean = (S.keys["a"] || S.keys["arrowleft"] ? -1 : 0) + (S.keys["d"] || S.keys["arrowright"] ? 1 : 0);
  const leanGood = f.veer !== 0 && lean === -f.veer;
  const leanBad = f.veer !== 0 && lean === f.veer;

  if (f.state === "run") {
    if (held) {
      f.tension += dt * 46 * sp.fight * rodSoft / lineStrength * (leanBad ? 1.5 : leanGood ? 0.55 : 1);
      f.dist -= dt * 1.1 * reelSpeed;
      if (rnd() < dt * 3) sfx.strain();
    } else {
      f.tension -= dt * 30;
      f.dist += dt * 3.4 * sp.fight;              // it takes line while you rest
    }
  } else if (f.state === "warn") {
    if (held) { f.tension += dt * 16 * rodSoft; f.dist -= dt * 2.4 * reelSpeed; }
    else f.tension -= dt * 26;
  } else {
    if (held) {
      f.dist -= dt * 4.6 * reelSpeed / (0.65 + sp.fight * 0.55);
      f.tension += dt * 7 * sp.fight * rodSoft / lineStrength;
      if (S.t > S.reelClickAt) { S.reelClickAt = S.t + 0.09; sfx.reel(); }
      if (rnd() < dt * 6) splash(f.x, WATER_Y, 2, 0.5);
    } else {
      f.tension -= dt * 34;
      f.dist += dt * 0.55;                        // slow drift away
    }
  }
  if (leanGood && f.state === "run") f.tension -= dt * 9;
  f.tension = clamp(f.tension, 0, 105);

  // fish position on the water, from distance
  const targetX = lerp(DOCK_X + 120, 880, clamp(f.dist / 48, 0, 1));
  f.x += (targetX - f.x) * Math.min(1, dt * 2.4) + f.veer * dt * 26 * (f.state === "run" ? 1 : 0.25);
  f.x = clamp(f.x, DOCK_X + 84, 900);
  if (f.leapV > 0 || f.leap > 0) {
    f.leap += f.leapV * dt;
    f.leapV -= 720 * dt;
    if (f.leap <= 0) { f.leap = 0; f.leapV = 0; splash(f.x, WATER_Y, 14, 1); ripple(f.x, WATER_Y, 40); }
  }
  if (rnd() < dt * 3) ripple(f.x, WATER_Y, rr(20, 44));

  if (f.tension >= 100) return loseFish("snap");
  if (f.dist > 58) return loseFish("ran");
  if (f.dist <= 2.2) return landFish();
}

// ---------- drawing helpers ---------------------------------------------------
function rrPath(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function panel(x, y, w, h, fill, stroke) {
  rrPath(x, y, w, h, 12);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); }
}
function text(str, x, y, size, color, align, weight, font) {
  ctx.fillStyle = color;
  ctx.font = `${weight || ""} ${size}px ${font || 'Georgia, "Times New Roman", serif'}`.trim();
  ctx.textAlign = align || "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillText(str, x, y);
}
function wrap(str, x, y, maxW, size, color, lineH, align) {
  ctx.font = `${size}px Georgia, serif`;
  const words = str.split(" ");
  let line = "", yy = y;
  for (const word of words) {
    const test = line ? line + " " + word : word;
    if (ctx.measureText(test).width > maxW && line) {
      text(line, x, yy, size, color, align || "left");
      line = word; yy += lineH;
    } else line = test;
  }
  if (line) text(line, x, yy, size, color, align || "left");
  return yy;
}

// A fish, drawn from shapes: body, tail, fin, gill, eye, markings.
function drawFish(x, y, len, sp, flip, wiggle, alpha) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(flip ? -1 : 1, 1);
  ctx.globalAlpha = alpha === undefined ? 1 : alpha;
  const hgt = len * 0.255;
  const wag = Math.sin(wiggle) * len * 0.06;
  // tail
  ctx.fillStyle = sp.fin;
  ctx.beginPath();
  ctx.moveTo(-len * 0.42, 0);
  ctx.quadraticCurveTo(-len * 0.68, -hgt * 1.05 + wag, -len * 0.74, -hgt * 1.25 + wag);
  ctx.quadraticCurveTo(-len * 0.6, 0, -len * 0.74, hgt * 1.25 + wag);
  ctx.quadraticCurveTo(-len * 0.68, hgt * 1.05 + wag, -len * 0.42, 0);
  ctx.fill();
  // body
  const grad = ctx.createLinearGradient(0, -hgt, 0, hgt);
  grad.addColorStop(0, sp.body);
  grad.addColorStop(0.62, sp.body);
  grad.addColorStop(1, sp.belly);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(-len * 0.48, 0);
  ctx.quadraticCurveTo(-len * 0.1, -hgt, len * 0.3, -hgt * 0.72);
  ctx.quadraticCurveTo(len * 0.52, -hgt * 0.3, len * 0.52, 0);
  ctx.quadraticCurveTo(len * 0.52, hgt * 0.3, len * 0.3, hgt * 0.72);
  ctx.quadraticCurveTo(-len * 0.1, hgt, -len * 0.48, 0);
  ctx.fill();
  // dorsal + pectoral fins
  ctx.fillStyle = sp.fin;
  ctx.beginPath();
  ctx.moveTo(-len * 0.12, -hgt * 0.82);
  ctx.quadraticCurveTo(len * 0.05, -hgt * 1.45, len * 0.22, -hgt * 0.78);
  ctx.quadraticCurveTo(len * 0.04, -hgt * 0.62, -len * 0.12, -hgt * 0.82);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(len * 0.08, hgt * 0.3);
  ctx.quadraticCurveTo(-len * 0.06, hgt * 0.95 + wag * 0.4, len * 0.2, hgt * 0.72);
  ctx.fill();
  // scale arcs + markings
  ctx.strokeStyle = "rgba(255,255,255,0.20)";
  ctx.lineWidth = Math.max(1, len * 0.012);
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.arc(len * (0.18 - i * 0.17), 0, hgt * (0.72 - i * 0.05), -1.1, 1.1);
    ctx.stroke();
  }
  if (sp.rarity >= 2) {
    ctx.fillStyle = "rgba(255,240,190,0.75)";
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.arc(len * (0.28 - i * 0.16), Math.sin(i * 2.1) * hgt * 0.34, len * 0.028, 0, 6.29);
      ctx.fill();
    }
  }
  if (sp.id === "crown") {
    ctx.fillStyle = "#e8c96a";
    for (let i = 0; i < 5; i++) {
      const cx = len * (0.34 - i * 0.13);
      ctx.beginPath();
      ctx.moveTo(cx - len * 0.045, -hgt * 0.66);
      ctx.lineTo(cx, -hgt * 1.02);
      ctx.lineTo(cx + len * 0.045, -hgt * 0.66);
      ctx.fill();
    }
  }
  if (sp.id === "pearlcat" || sp.id === "velveteel") {
    ctx.strokeStyle = sp.belly;
    ctx.lineWidth = Math.max(1.4, len * 0.016);
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(len * 0.48, s * hgt * 0.16);
      ctx.quadraticCurveTo(len * 0.72, s * hgt * 0.5, len * 0.86, s * hgt * 0.28 + wag);
      ctx.stroke();
    }
  }
  // gill + eye + mouth
  ctx.strokeStyle = "rgba(20,30,40,0.35)";
  ctx.lineWidth = Math.max(1.2, len * 0.014);
  ctx.beginPath();
  ctx.arc(len * 0.3, 0, hgt * 0.66, -1.15, 1.15);
  ctx.stroke();
  ctx.fillStyle = "#fff";
  ctx.beginPath(); ctx.arc(len * 0.36, -hgt * 0.24, len * 0.042, 0, 6.29); ctx.fill();
  ctx.fillStyle = "#14202c";
  ctx.beginPath(); ctx.arc(len * 0.38, -hgt * 0.24, len * 0.023, 0, 6.29); ctx.fill();
  ctx.strokeStyle = "rgba(20,30,40,0.55)";
  ctx.beginPath();
  ctx.arc(len * 0.47, hgt * 0.08, len * 0.05, 0.4, 2.2);
  ctx.stroke();
  ctx.restore();
}

// ---------- scene -------------------------------------------------------------
function drawScene() {
  const wb = watchBlend();
  const spot = SPOTS[S.spot];
  ctx.save();
  if (S.shake > 0) ctx.translate(rr(-S.shake, S.shake) * 0.4, rr(-S.shake, S.shake) * 0.4);

  // sky
  const sky = ctx.createLinearGradient(0, 0, 0, WATER_Y);
  sky.addColorStop(0, wb.skyTop);
  sky.addColorStop(1, wb.skyLow);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, SCENE_W, WATER_Y);

  // sun / moon + halo
  const sunX = lerp(180, 760, clamp(S.dayTime * 1.15, 0, 1));
  const sunY = 60 + wb.sunY * 560;
  const halo = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 190);
  halo.addColorStop(0, wb.glow > 0.9 ? "rgba(220,230,255,0.35)" : "rgba(255,214,140,0.55)");
  halo.addColorStop(1, "rgba(255,214,140,0)");
  ctx.fillStyle = halo;
  ctx.fillRect(sunX - 200, sunY - 200, 400, 400);
  ctx.fillStyle = wb.sun;
  ctx.beginPath(); ctx.arc(sunX, sunY, wb.glow > 0.9 ? 26 : 34, 0, 6.29); ctx.fill();
  if (wb.glow > 0.9) {
    ctx.fillStyle = wb.skyTop;
    ctx.beginPath(); ctx.arc(sunX + 16, sunY - 9, 21, 0, 6.29); ctx.fill();
    // stars
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    for (let i = 0; i < 70; i++) {
      const sx = (i * 137.5) % SCENE_W, sy = (i * 89.3) % 300;
      const tw = 0.4 + 0.6 * Math.abs(Math.sin(S.t * 1.4 + i));
      ctx.globalAlpha = tw * 0.8;
      ctx.fillRect(sx, sy, 2, 2);
    }
    ctx.globalAlpha = 1;
  }

  // clouds (slow drift, deterministic shapes)
  ctx.fillStyle = wb.glow > 0.9 ? "rgba(40,54,90,0.55)" : "rgba(255,246,230,0.55)";
  for (let i = 0; i < 5; i++) {
    const cx = ((i * 263 + S.t * (4 + i)) % (SCENE_W + 240)) - 120;
    const cy = 118 + (i % 3) * 38;
    for (const [ox, oy, r] of [[0, 0, 23], [25, 4, 18], [-26, 5, 16], [8, -10, 16]]) {
      ctx.beginPath(); ctx.arc(cx + ox, cy + oy, r, 0, 6.29); ctx.fill();
    }
  }

  // birds
  if (wb.glow < 0.9) {
    ctx.strokeStyle = "rgba(30,42,58,0.75)";
    ctx.lineWidth = 2.4;
    for (let i = 0; i < 4; i++) {
      const bx = ((S.t * 26 + i * 190) % (SCENE_W + 160)) - 80;
      const by = 92 + i * 26 + Math.sin(S.t * 1.7 + i * 2) * 7;
      const flap = Math.sin(S.t * 7 + i * 1.7) * 6;
      ctx.beginPath();
      ctx.moveTo(bx - 13, by + flap);
      ctx.quadraticCurveTo(bx - 4, by - 5, bx, by);
      ctx.quadraticCurveTo(bx + 4, by - 5, bx + 13, by + flap);
      ctx.stroke();
    }
  }

  // far hills + lighthouse silhouette
  ctx.fillStyle = hexLerp(spot.hillFar, "#2c3a5c", wb.glow * 0.55);
  ctx.beginPath();
  ctx.moveTo(0, WATER_Y);
  for (let x = 0; x <= SCENE_W; x += 32) {
    ctx.lineTo(x, WATER_Y - 52 - Math.sin(x * 0.008 + 1.4) * 30 - Math.sin(x * 0.021) * 12);
  }
  ctx.lineTo(SCENE_W, WATER_Y);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = hexLerp(spot.hill, "#1e2c47", wb.glow * 0.6);
  ctx.beginPath();
  ctx.moveTo(0, WATER_Y);
  for (let x = 0; x <= SCENE_W; x += 32) {
    ctx.lineTo(x, WATER_Y - 18 - Math.sin(x * 0.011 + 4.2) * 20 - Math.sin(x * 0.03 + 1) * 7);
  }
  ctx.lineTo(SCENE_W, WATER_Y);
  ctx.closePath(); ctx.fill();
  // pine silhouettes on the near hill
  ctx.fillStyle = hexLerp("#33513c", "#16233a", wb.glow * 0.6);
  for (let i = 0; i < 16; i++) {
    const px = 300 + i * 40 + Math.sin(i * 7.3) * 12;
    const py = WATER_Y - 20 - Math.sin(px * 0.011 + 4.2) * 20;
    const ph = 22 + (i % 4) * 7;
    ctx.beginPath();
    ctx.moveTo(px, py - ph); ctx.lineTo(px - 10, py); ctx.lineTo(px + 10, py);
    ctx.closePath(); ctx.fill();
  }
  // lighthouse with a sweeping beam at dusk/night
  const lhX = 852, lhY = WATER_Y - 66;
  ctx.fillStyle = "#e8e0cc";
  ctx.fillRect(lhX - 9, lhY - 58, 18, 58);
  ctx.fillStyle = "#b34a3c";
  ctx.fillRect(lhX - 9, lhY - 44, 18, 10);
  ctx.fillRect(lhX - 9, lhY - 24, 18, 10);
  ctx.fillStyle = "#2c3547";
  ctx.fillRect(lhX - 11, lhY - 68, 22, 11);
  if (wb.glow > 0.4) {
    const beamA = Math.sin(S.t * 0.35) * 0.5 + 2.75;
    const beam = ctx.createLinearGradient(lhX, lhY - 62, lhX + Math.cos(beamA) * 330, lhY - 62 + Math.sin(beamA) * 330);
    beam.addColorStop(0, "rgba(255,240,180,0.30)");
    beam.addColorStop(1, "rgba(255,240,180,0)");
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(lhX, lhY - 62);
    ctx.lineTo(lhX + Math.cos(beamA - 0.09) * 330, lhY - 62 + Math.sin(beamA - 0.09) * 330);
    ctx.lineTo(lhX + Math.cos(beamA + 0.09) * 330, lhY - 62 + Math.sin(beamA + 0.09) * 330);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#ffeeb0";
    ctx.beginPath(); ctx.arc(lhX, lhY - 62, 5, 0, 6.29); ctx.fill();
  }

  // water body
  const water = ctx.createLinearGradient(0, WATER_Y, 0, H);
  water.addColorStop(0, hexLerp(spot.waterTop, "#1c3d63", wb.glow * 0.5));
  water.addColorStop(0.25, hexLerp(spot.waterTop, spot.waterDeep, 0.55));
  water.addColorStop(1, spot.waterDeep);
  ctx.fillStyle = water;
  ctx.fillRect(0, WATER_Y, SCENE_W, H - WATER_Y);

  // sun glitter column
  ctx.fillStyle = wb.glow > 0.9 ? "rgba(210,225,255,0.20)" : "rgba(255,220,150,0.28)";
  for (let i = 0; i < 46; i++) {
    const gy = WATER_Y + 6 + i * 5.6;
    const spread = 14 + i * 2.4;
    const gx = sunX + Math.sin(i * 12.9 + S.t * 2.2) * spread;
    const gw = 12 + ((i * 37) % 30);
    ctx.globalAlpha = 0.5 - i * 0.008;
    ctx.fillRect(gx - gw / 2, gy, gw, 2.4);
  }
  ctx.globalAlpha = 1;

  // god rays under the surface
  ctx.fillStyle = "rgba(200,235,255,0.05)";
  for (let i = 0; i < 5; i++) {
    const rx = 380 + i * 120 + Math.sin(S.t * 0.4 + i) * 16;
    ctx.beginPath();
    ctx.moveTo(rx, WATER_Y);
    ctx.lineTo(rx + 44, WATER_Y);
    ctx.lineTo(rx + 110, H);
    ctx.lineTo(rx + 10, H);
    ctx.closePath(); ctx.fill();
  }

  // seabed, stones, weed
  ctx.fillStyle = "rgba(10,26,34,0.55)";
  ctx.beginPath();
  ctx.moveTo(0, H);
  for (let x = 0; x <= SCENE_W; x += 40) ctx.lineTo(x, H - 26 - Math.sin(x * 0.014 + 2) * 14);
  ctx.lineTo(SCENE_W, H);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = hexLerp(spot.reed, "#12302c", 0.35);
  ctx.lineWidth = 3;
  for (let i = 0; i < 26; i++) {
    const wx = 260 + ((i * 173) % 640);
    const sway = Math.sin(S.t * 1.3 + i * 1.9) * 9;
    ctx.beginPath();
    ctx.moveTo(wx, H - 18);
    ctx.quadraticCurveTo(wx + sway, H - 70, wx + sway * 1.7, H - 104 - (i % 4) * 16);
    ctx.stroke();
  }

  // fish shadows cruising under the surface
  for (const sh of S.shadows) {
    const sp = SPECIES[Math.floor(Math.abs(Math.sin(sh.phase * 3)) * 6) % SPECIES.length];
    drawFish(sh.x, sh.y, 74 * sh.size, { ...sp, rarity: 0, id: "shadow", body: "rgba(8,30,44,0.55)", fin: "rgba(8,30,44,0.55)", belly: "rgba(8,30,44,0.4)" },
      sh.dir < 0, sh.phase * 2, 0.8);
  }

  // ripples
  for (const r of S.ripples) {
    ctx.strokeStyle = `rgba(235,248,255,${0.5 * (1 - r.age / 1.4)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(r.x, r.y, r.r, r.r * 0.22, 0, 0, 6.29);
    ctx.stroke();
  }

  drawDockAndFisher(wb);
  drawLineAndFish(wb);

  // splash particles
  for (const p of S.particles) {
    ctx.fillStyle = p.color;
    ctx.globalAlpha = 1 - p.age / p.life;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.29); ctx.fill();
  }
  ctx.globalAlpha = 1;

  // fireflies at dusk and night
  if (wb.glow > 0.55) {
    for (let i = 0; i < 22; i++) {
      const fx = 60 + ((i * 211 + S.t * (9 + i % 5)) % 840);
      const fy = WATER_Y - 30 - ((i * 67) % 150) + Math.sin(S.t * 1.8 + i * 2.4) * 12;
      const a = Math.max(0, Math.sin(S.t * 2.2 + i * 3.1)) * (wb.glow - 0.4);
      ctx.fillStyle = `rgba(255,240,160,${a})`;
      ctx.beginPath(); ctx.arc(fx, fy, 2.4, 0, 6.29); ctx.fill();
    }
  }

  // time-of-day tint + vignette
  ctx.fillStyle = wb.tint;
  ctx.fillRect(0, 0, SCENE_W, H);
  const vig = ctx.createRadialGradient(458, 360, 330, 458, 360, 760);
  vig.addColorStop(0, "rgba(0,0,0,0)");
  vig.addColorStop(1, "rgba(4,10,18,0.38)");
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, SCENE_W, H);
  ctx.restore();
}

function drawDockAndFisher(wb) {
  const spot = SPOTS[S.spot];
  // reeds at the near bank
  ctx.strokeStyle = hexLerp(spot.reed, "#1d3a2e", wb.glow * 0.4);
  ctx.lineWidth = 3.4;
  for (let i = 0; i < 18; i++) {
    const rx = 244 + i * 11 + Math.sin(i * 5.1) * 5;
    const sway = Math.sin(S.t * 1.6 + i) * 5;
    ctx.beginPath();
    ctx.moveTo(rx, WATER_Y + 26);
    ctx.quadraticCurveTo(rx + sway, WATER_Y - 26, rx + sway * 1.8, WATER_Y - 48 - (i % 4) * 10);
    ctx.stroke();
    if (i % 3 === 0) {
      ctx.fillStyle = "#6b4a2f";
      ctx.fillRect(rx + sway * 1.8 - 3, WATER_Y - 66 - (i % 4) * 10, 6, 18);
    }
  }
  // dock planks + posts
  ctx.fillStyle = "#5d4630";
  ctx.fillRect(0, DOCK_Y, 252, 13);
  ctx.fillStyle = "#6e5539";
  for (let i = 0; i < 7; i++) ctx.fillRect(4 + i * 36, DOCK_Y, 32, 13);
  ctx.fillStyle = "#46341f";
  for (const px of [26, 118, 218]) ctx.fillRect(px, DOCK_Y + 10, 13, 92);
  ctx.strokeStyle = "rgba(0,0,0,0.25)";
  ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(0, DOCK_Y + 13); ctx.lineTo(252, DOCK_Y + 13); ctx.stroke();
  // bucket of the day's catch beside the fisher
  ctx.fillStyle = "#7d8a94";
  ctx.beginPath();
  ctx.moveTo(DOCK_X - 74, DOCK_Y - 34); ctx.lineTo(DOCK_X - 30, DOCK_Y - 34);
  ctx.lineTo(DOCK_X - 36, DOCK_Y); ctx.lineTo(DOCK_X - 68, DOCK_Y);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#9fb2bd";
  ctx.fillRect(DOCK_X - 76, DOCK_Y - 39, 48, 7);
  if (S.catches.length > 0) {
    const c = S.catches[S.catches.length - 1];
    const sp = SPECIES.find((s) => s.id === c.id) || SPECIES[0];
    drawFish(DOCK_X - 52, DOCK_Y - 40, 38, sp, false, S.t * 3, 1);
  }
  text(`${S.catches.length} caught`, DOCK_X - 52, DOCK_Y + 30, 15, "rgba(240,248,255,0.92)", "center", "bold");

  // lantern on a post — the pier's namesake
  ctx.fillStyle = "#3c2d1e";
  ctx.fillRect(34, DOCK_Y - 108, 7, 108);
  const lampGlow = 0.25 + wb.glow * 0.75;
  const lg = ctx.createRadialGradient(37, DOCK_Y - 118, 4, 37, DOCK_Y - 118, 92);
  lg.addColorStop(0, `rgba(255,205,110,${0.55 * lampGlow})`);
  lg.addColorStop(1, "rgba(255,205,110,0)");
  ctx.fillStyle = lg;
  ctx.fillRect(-63, DOCK_Y - 218, 200, 200);
  ctx.fillStyle = "#2c3547";
  ctx.fillRect(26, DOCK_Y - 132, 23, 27);
  ctx.fillStyle = `rgba(255,214,130,${0.45 + lampGlow * 0.55})`;
  ctx.fillRect(30, DOCK_Y - 128, 15, 19);

  // the fisher: boots, coat, scarf, hat — leaning into the fight
  const lean = S.mode === "fighting" && S.fish ? clamp(S.fish.tension / 100, 0, 1) * 9 : S.mode === "charging" ? -S.power * 7 : Math.sin(S.t * 1.4) * 1.6;
  const fx = DOCK_X, fy = DOCK_Y;
  ctx.save();
  ctx.translate(fx, fy);
  ctx.rotate(lean * 0.004);
  ctx.fillStyle = "#2e2a33";                                    // boots + legs
  ctx.fillRect(-13, -52, 10, 52);
  ctx.fillRect(4, -52, 10, 52);
  ctx.fillRect(-16, -8, 15, 8);
  ctx.fillRect(3, -8, 16, 8);
  const coat = ctx.createLinearGradient(0, -128, 0, -46);      // coat
  coat.addColorStop(0, "#b3543e");
  coat.addColorStop(1, "#8c3d2c");
  ctx.fillStyle = coat;
  ctx.beginPath();
  ctx.moveTo(-19, -46);
  ctx.quadraticCurveTo(-23, -104, -13, -126);
  ctx.lineTo(15, -126);
  ctx.quadraticCurveTo(24, -100, 19, -46);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#e8c96a";                                    // belt + buttons
  ctx.fillRect(-19, -72, 39, 6);
  ctx.fillStyle = "#f4e3b2";
  for (const by of [-112, -98, -84]) { ctx.beginPath(); ctx.arc(6, by, 2.6, 0, 6.29); ctx.fill(); }
  ctx.fillStyle = "#f0c8a0";                                    // head
  ctx.beginPath(); ctx.arc(3, -142, 15, 0, 6.29); ctx.fill();
  ctx.fillStyle = "#5d4630";                                    // beard
  ctx.beginPath(); ctx.arc(9, -133, 9, 0.2, 2.6); ctx.fill();
  ctx.fillStyle = "#33475c";                                    // hat
  ctx.beginPath(); ctx.ellipse(3, -154, 24, 6, 0, 0, 6.29); ctx.fill();
  ctx.fillRect(-11, -172, 28, 19);
  ctx.fillStyle = "#e8c96a";
  ctx.fillRect(-11, -158, 28, 5);
  ctx.strokeStyle = "#7fb2d9";                                  // scarf, fluttering
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(-6, -128);
  ctx.quadraticCurveTo(-30, -122 + Math.sin(S.t * 3.2) * 4, -46, -106 + Math.sin(S.t * 3.2 + 1) * 7);
  ctx.stroke();
  // arms reaching to the rod grip
  const gripX = 34, gripY = -104;
  ctx.strokeStyle = "#9c4633";
  ctx.lineWidth = 11;
  ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(12, -118); ctx.quadraticCurveTo(28, -112, gripX, gripY); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(8, -104); ctx.quadraticCurveTo(24, -96, gripX - 6, gripY + 9); ctx.stroke();
  ctx.fillStyle = "#f0c8a0";
  ctx.beginPath(); ctx.arc(gripX, gripY, 6, 0, 6.29); ctx.fill();
  ctx.restore();

  // rod, bending under load
  const tip = rodTip();
  const grip = { x: DOCK_X + 34, y: DOCK_Y - 104 };
  ctx.strokeStyle = "#4a3520";
  ctx.lineWidth = 4.6;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(grip.x - 22, grip.y + 16);
  ctx.quadraticCurveTo((grip.x + tip.x) / 2 + 18, (grip.y + tip.y) / 2 - 26, tip.x, tip.y);
  ctx.stroke();
  ctx.strokeStyle = "rgba(255,230,190,0.5)";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(grip.x - 22, grip.y + 14);
  ctx.quadraticCurveTo((grip.x + tip.x) / 2 + 18, (grip.y + tip.y) / 2 - 28, tip.x, tip.y - 1);
  ctx.stroke();
  // reel
  ctx.fillStyle = "#c9a24d";
  ctx.beginPath(); ctx.arc(grip.x + 2, grip.y + 13, 8, 0, 6.29); ctx.fill();
  ctx.fillStyle = "#2c3547";
  ctx.beginPath(); ctx.arc(grip.x + 2, grip.y + 13, 3.4, 0, 6.29); ctx.fill();
}

function drawLineAndFish(wb) {
  const tip = rodTip();
  let end = null;
  if (S.mode === "casting" || S.mode === "waiting" || S.mode === "bite") {
    if (S.bobber) end = { x: S.bobber.x, y: S.bobber.y + (S.bobber.landed ? Math.sin(S.t * 2.6) * 2.4 + S.bobber.dip * 13 : 0) };
  } else if (S.mode === "fighting" && S.fish) {
    end = { x: S.fish.x + 26, y: WATER_Y - 4 - S.fish.leap };
  }
  if (end) {
    const taut = S.mode === "fighting" ? clamp(S.fish.tension / 100, 0, 1) : 0.25;
    const sag = lerp(64, 4, taut);
    ctx.strokeStyle = taut > 0.75 ? "rgba(255,120,90,0.95)" : "rgba(245,250,255,0.85)";
    ctx.lineWidth = taut > 0.75 ? 2.4 : 1.7;
    ctx.beginPath();
    ctx.moveTo(tip.x, tip.y);
    ctx.quadraticCurveTo((tip.x + end.x) / 2, Math.max(tip.y, end.y) + sag * 0.4, end.x, end.y);
    ctx.stroke();
  }

  if ((S.mode === "waiting" || S.mode === "bite" || S.mode === "casting") && S.bobber) {
    const b = S.bobber;
    const by = b.y + (b.landed ? Math.sin(S.t * 2.6) * 2.4 + b.dip * 13 : 0);
    ctx.fillStyle = "#d8543e";
    ctx.beginPath(); ctx.arc(b.x, by, 7, Math.PI, 0); ctx.fill();
    ctx.fillStyle = "#f7f2e2";
    ctx.beginPath(); ctx.arc(b.x, by, 7, 0, Math.PI); ctx.fill();
    ctx.strokeStyle = "rgba(20,30,40,0.4)";
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(b.x, by, 7, 0, 6.29); ctx.stroke();
    ctx.fillStyle = "#2c3547";
    ctx.fillRect(b.x - 1.4, by - 15, 2.8, 9);
    if (S.mode === "bite") {
      const pulse = 1 + Math.sin(S.t * 18) * 0.16;
      ctx.save();
      ctx.translate(b.x, by - 58);
      ctx.scale(pulse, pulse);
      ctx.fillStyle = "#ffd970";
      ctx.strokeStyle = "#8c5a1d";
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, 21, 0, 6.29); ctx.fill(); ctx.stroke();
      text("!", 0, 12, 34, "#7a3b12", "center", "bold");
      ctx.restore();
    }
  }

  if (S.mode === "fighting" && S.fish) {
    const f = S.fish;
    const len = 84 + f.kg * 11;
    const fy = WATER_Y + 16 - f.leap;
    if (f.leap > 4) {
      ctx.save();
      ctx.translate(f.x, fy);
      ctx.rotate(clamp(-f.leapV * 0.0011, -0.7, 0.7));
      drawFish(0, 0, len, f.sp, true, S.t * 16, 1);
      ctx.restore();
    } else {
      drawFish(f.x, fy, len, f.sp, true, S.t * (f.state === "run" ? 17 : 8), 0.96);
    }
    // telegraph ring: amber gathering, red running, green resting
    const ringColor = f.state === "run" ? "rgba(255,90,70,0.85)" : f.state === "warn" ? "rgba(255,190,80,0.9)" : "rgba(140,240,160,0.8)";
    ctx.strokeStyle = ringColor;
    ctx.lineWidth = 3;
    ctx.setLineDash([9, 7]);
    ctx.beginPath();
    ctx.ellipse(f.x, WATER_Y + 4, len * 0.62, 15, 0, 0, 6.29);
    ctx.stroke();
    ctx.setLineDash([]);
    if (f.veer !== 0 && f.state !== "rest") {
      text(f.veer < 0 ? "◀ veering left — lean D" : "veering right — lean A ▶", f.x, WATER_Y - 56 - f.leap, 17, "#ffe9a3", "center", "bold");
    }
  }
}

// ---------- HUD over the water --------------------------------------------------
function drawHUD() {
  S.clickZones = S.clickZones.filter((z) => z.ledger);
  // title plaque
  panel(16, 14, 252, 58, "rgba(10,24,36,0.72)", "rgba(255,217,112,0.45)");
  text("TIDELEDGER", 32, 42, 27, "#ffd970", "left", "bold");
  text("one cast at dusk", 33, 62, 15, "rgba(230,242,250,0.85)", "left", "italic");

  // spot tabs
  SPOTS.forEach((spot, i) => {
    const x = 284 + i * 168, y = 14, w = 160, h = 44;
    const active = S.spot === i;
    panel(x, y, w, h, active ? "rgba(255,217,112,0.92)" : "rgba(10,24,36,0.66)", active ? "#8c5a1d" : "rgba(255,255,255,0.28)");
    text(`${spot.key}  ${spot.name}`, x + w / 2, y + 29, 16.5, active ? "#4a2f10" : "#eaf3fa", "center", "bold");
    S.clickZones.push({ x, y, w, h, action: () => switchSpot(i) });
  });
  // shop + mute buttons
  const buttons = [
    { label: S.shopOpen ? "Close shop (B)" : "Shop (B)", x: 792, action: () => { S.shopOpen = !S.shopOpen; } },
    { label: isMuted() ? "♪ off (M)" : "♪ on (M)", x: 792, y: 64, action: () => toggleMute() },
  ];
  buttons.forEach((b, i) => {
    const y = b.y || 14;
    panel(b.x, y, 108, 40, "rgba(10,24,36,0.7)", "rgba(255,255,255,0.3)");
    text(b.label, b.x + 54, y + 26, 15, "#eaf3fa", "center", "bold");
    S.clickZones.push({ x: b.x, y, w: 108, h: 40, action: b.action });
  });

  // day progress: sun arc with watch names
  const arcX = 30, arcY = 96, arcW = 300;
  panel(arcX - 12, arcY - 24, arcW + 24, 68, "rgba(10,24,36,0.55)", "rgba(255,255,255,0.18)");
  text(`Day ${S.day} · ${WATCHES[watchIndex()].name}`, arcX, arcY - 6, 16, "#ffe9a3", "left", "bold");
  ctx.strokeStyle = "rgba(255,255,255,0.35)";
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(arcX, arcY + 18); ctx.lineTo(arcX + arcW, arcY + 18); ctx.stroke();
  const grad = ctx.createLinearGradient(arcX, 0, arcX + arcW, 0);
  grad.addColorStop(0, "#f7c98b"); grad.addColorStop(0.35, "#bfe6f2");
  grad.addColorStop(0.68, "#f28c5a"); grad.addColorStop(1, "#5a6fb8");
  ctx.strokeStyle = grad;
  ctx.beginPath(); ctx.moveTo(arcX, arcY + 18); ctx.lineTo(arcX + arcW * clamp(S.dayTime, 0, 1), arcY + 18); ctx.stroke();
  ctx.fillStyle = "#fff2c4";
  ctx.beginPath(); ctx.arc(arcX + arcW * clamp(S.dayTime, 0, 1), arcY + 18, 7, 0, 6.29); ctx.fill();
  WATCHES.forEach((w, i) => text(w.name, arcX + arcW * (i / 4 + 0.125), arcY + 34, 12.5, "rgba(230,242,250,0.8)", "center"));

  // cast power meter
  if (S.mode === "charging") {
    const x = 330, y = 640, w = 360, h = 26;
    panel(x - 14, y - 40, w + 28, 84, "rgba(10,24,36,0.78)", "rgba(255,217,112,0.5)");
    text("CAST POWER — release to throw", x + w / 2, y - 14, 16, "#ffe9a3", "center", "bold");
    ctx.fillStyle = "rgba(255,255,255,0.16)";
    rrPath(x, y, w, h, 8); ctx.fill();
    const pg = ctx.createLinearGradient(x, 0, x + w, 0);
    pg.addColorStop(0, "#7fd08a"); pg.addColorStop(0.55, "#ffd970"); pg.addColorStop(1, "#ff7a5c");
    ctx.fillStyle = pg;
    rrPath(x, y, Math.max(10, w * S.power), h, 8); ctx.fill();
    for (const [zx, label] of [[0.19, "shallows"], [0.56, "mid-water"], [0.88, "the deep"]]) {
      text(label, x + w * zx, y + h + 19, 13, "rgba(230,242,250,0.9)", "center");
    }
    // landing marker preview
    const lx = lerp(360, 860, S.power);
    ctx.strokeStyle = "rgba(255,217,112,0.9)";
    ctx.lineWidth = 2.4;
    ctx.setLineDash([6, 6]);
    ctx.beginPath(); ctx.ellipse(lx, WATER_Y + 6, 30, 8, 0, 0, 6.29); ctx.stroke();
    ctx.setLineDash([]);
  }

  // fight gauges: tension + distance, big and readable
  if (S.mode === "fighting" && S.fish) {
    const f = S.fish;
    const x = 300, y = 596, w = 430;
    panel(x - 18, y - 46, w + 36, 118, "rgba(10,24,36,0.8)", "rgba(255,255,255,0.25)");
    const stateLabel = f.state === "run" ? "RUNNING — EASE OFF!" : f.state === "warn" ? "ABOUT TO RUN…" : "RESTING — REEL!";
    const stateColor = f.state === "run" ? "#ff8a70" : f.state === "warn" ? "#ffcf7a" : "#9fe8a9";
    text(stateLabel, x + w / 2, y - 18, 22, stateColor, "center", "bold");
    text("LINE TENSION", x, y + 8, 13.5, "rgba(230,242,250,0.85)", "left", "bold");
    ctx.fillStyle = "rgba(255,255,255,0.16)";
    rrPath(x, y + 14, w, 20, 8); ctx.fill();
    const tg = ctx.createLinearGradient(x, 0, x + w, 0);
    tg.addColorStop(0, "#7fd08a"); tg.addColorStop(0.62, "#ffd970"); tg.addColorStop(0.85, "#ff9a5c"); tg.addColorStop(1, "#ff5040");
    ctx.fillStyle = tg;
    rrPath(x, y + 14, Math.max(10, w * clamp(f.tension / 100, 0, 1)), 20, 8); ctx.fill();
    if (f.tension > 78) text("⚠ IT WILL SNAP", x + w, y + 8, 15, "#ff8a70", "right", "bold");
    text(`DISTANCE  ${f.dist.toFixed(1)} m`, x, y + 56, 14.5, "#eaf3fa", "left", "bold");
    ctx.fillStyle = "rgba(255,255,255,0.16)";
    rrPath(x + 150, y + 42, w - 150, 13, 6); ctx.fill();
    ctx.fillStyle = "#6fb7e8";
    rrPath(x + 150, y + 42, Math.max(8, (w - 150) * clamp(1 - f.dist / 58, 0, 1)), 13, 6); ctx.fill();
    text("hold SPACE to reel · A/D lean against the veer", x + w / 2, y + 66, 13.5, "rgba(230,242,250,0.8)", "center", "italic");
  }

  // message ribbon
  if (S.t < S.messageUntil && S.mode !== "caught" && S.mode !== "dayend") {
    ctx.font = "italic 19px Georgia, serif";
    const mw = ctx.measureText(S.message).width + 44;
    panel(458 - mw / 2, 128, mw, 38, "rgba(10,24,36,0.72)", "rgba(255,217,112,0.4)");
    text(S.message, 458, 153, 19, "#fdf3d8", "center", "italic");
  }
  // banner
  if (S.t < S.bannerUntil && S.mode !== "caught" && S.mode !== "dayend" && !S.shopOpen && !S.helpOpen) {
    const a = clamp((S.bannerUntil - S.t) / 0.5, 0, 1);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = "bold 40px Georgia, serif";
    const bw = ctx.measureText(S.banner).width + 64;
    panel(458 - bw / 2, 196, bw, 62, "rgba(58,38,12,0.88)", "#ffd970");
    text(S.banner, 458, 238, 40, "#ffd970", "center", "bold");
    ctx.restore();
  }
  // floaters
  for (const f of S.floaters) {
    ctx.save();
    ctx.globalAlpha = clamp(1.9 - f.age, 0, 1);
    text(f.text, f.x, f.y, f.size, f.color, "center", "bold");
    ctx.restore();
  }
  // controls footer
  if (S.mode !== "fighting" && S.mode !== "charging" && !S.shopOpen) {
    text("hold SPACE/click: charge & reel · release: cast · press on the bite · 1/2/3 spot · B shop · H help · M mute",
      458, 706, 14.5, "rgba(235,245,252,0.78)", "center");
  }
}

// ---------- the ledger board -----------------------------------------------------
function drawLedger() {
  const x = SCENE_W, w = W - SCENE_W;
  // wooden board
  const wood = ctx.createLinearGradient(x, 0, W, 0);
  wood.addColorStop(0, "#4a3520");
  wood.addColorStop(0.5, "#5d4630");
  wood.addColorStop(1, "#43301c");
  ctx.fillStyle = wood;
  ctx.fillRect(x, 0, w, H);
  ctx.strokeStyle = "rgba(0,0,0,0.3)";
  ctx.lineWidth = 2;
  for (let i = 1; i < 5; i++) { ctx.beginPath(); ctx.moveTo(x + (w / 5) * i, 0); ctx.lineTo(x + (w / 5) * i, H); ctx.stroke(); }
  // paper sheet, pinned
  const px = x + 18, py = 16, pw = w - 36, ph = H - 32;
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.5)";
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 6;
  panel(px, py, pw, ph, "#f3e5c3", "#c9b183");
  ctx.restore();
  ctx.fillStyle = "#b34a3c";
  for (const [pinX, pinY] of [[px + 18, py + 16], [px + pw - 18, py + 16]]) {
    ctx.beginPath(); ctx.arc(pinX, pinY, 6, 0, 6.29); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.5)";
    ctx.beginPath(); ctx.arc(pinX - 2, pinY - 2, 2, 0, 6.29); ctx.fill();
    ctx.fillStyle = "#b34a3c";
  }
  const ink = "#3a2c18", faded = "#7a6748";
  text("THE DAY'S LEDGER", px + pw / 2, py + 44, 23, ink, "center", "bold");
  text(`Day ${S.day} · ${WATCHES[watchIndex()].name} · ${SPOTS[S.spot].name}`, px + pw / 2, py + 68, 14.5, faded, "center", "italic");
  ctx.strokeStyle = "#c9b183";
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(px + 20, py + 80); ctx.lineTo(px + pw - 20, py + 80); ctx.stroke();

  // headline numbers: catch counted, day priced
  text(`${S.catches.length}`, px + 58, py + 128, 44, ink, "center", "bold");
  text("fish caught", px + 58, py + 150, 14, faded, "center");
  text(`${dayValue()}c`, px + pw - 62, py + 128, 40, "#8c5a1d", "center", "bold");
  text("day's worth", px + pw - 62, py + 150, 14, faded, "center");
  ctx.beginPath(); ctx.moveTo(px + pw / 2, py + 92); ctx.lineTo(px + pw / 2, py + 152); ctx.stroke();

  // catch rows, newest first
  let ry = py + 186;
  const rows = [...S.catches].reverse().slice(0, 7);
  if (rows.length === 0) {
    wrap("No entries yet. The first cast writes the first line.", px + pw / 2, ry + 16, pw - 56, 15.5, faded, 21, "center");
    ry += 58;
  }
  for (const c of rows) {
    const sp = SPECIES.find((s) => s.id === c.id) || SPECIES[0];
    drawFish(px + 37, ry - 6, 37, sp, false, S.t * 2 + ry, 1);
    text(c.name, px + 63, ry, 16.5, ink, "left", "bold");
    text(`${c.kg.toFixed(2)} kg${" ★".repeat(c.stars)} · ${c.watch}`, px + 63, ry + 17, 13, faded, "left");
    text(`+${c.value}c`, px + pw - 22, ry + 4, 18, "#8c5a1d", "right", "bold");
    ctx.strokeStyle = "rgba(160,130,84,0.35)";
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(px + 20, ry + 26); ctx.lineTo(px + pw - 20, ry + 26); ctx.stroke();
    ry += 42;
  }
  if (S.catches.length > 7) {
    text(`…and ${S.catches.length - 7} earlier entries`, px + pw / 2, ry + 4, 13.5, faded, "center", "italic");
    ry += 24;
  }

  // field notes fill the page on a slow morning
  if (ry < py + 330) {
    const ny = ry + 16;
    text("FIELD NOTES — biting here, by watch", px + 22, ny, 13, faded, "left", "bold");
    const here = SPECIES.filter((s) => s.spots.includes(S.spot));
    here.slice(0, 5).forEach((s, i) => {
      const hours = s.hours.map((h) => WATCHES[h].name).join(" · ");
      text(s.name, px + 22, ny + 24 + i * 21, 14.5, ink, "left");
      text(hours, px + pw - 22, ny + 24 + i * 21, 13, faded, "right");
    });
  }
  // the order, then purse + tackle
  const oy = Math.max(ry + 10, py + 452);
  panel(px + 16, oy, pw - 32, 86, S.orderDone ? "#e2efc8" : "#efe0ba", S.orderDone ? "#8fae5f" : "#c9b183");
  if (S.order) {
    const want = SPECIES.find((s) => s.id === S.order.want);
    text(S.orderDone ? "✓ ORDER FILLED" : "TODAY'S ORDER", px + 30, oy + 26, 14, faded, "left", "bold");
    text(`${S.order.who}: ${S.order.n}× ${want.name}`, px + 28, oy + 50, 15, ink, "left", "bold");
    text(S.orderDone ? `Bonus paid: +${S.order.bonus}c` : `Progress ${S.order.got}/${S.order.n} · bonus +${S.order.bonus}c`, px + 30, oy + 72, 14, faded, "left");
    drawFish(px + pw - 42, oy + 44, 44, want, false, S.t * 2.4, 1);
  }
  const ty = oy + 100;
  text(`Purse  ${S.coins} coins`, px + 22, ty + 8, 19, ink, "left", "bold");
  text(`streak ${S.streak} · best ${S.bestKg.toFixed(2)} kg`, px + pw - 22, ty + 8, 13.5, faded, "right");
  const bait = BAITS[S.bait];
  const stock = S.baitStock[S.bait] === Infinity ? "∞" : S.baitStock[S.bait];
  text(`Bait: ${bait.name} (${stock})`, px + 22, ty + 34, 15, ink, "left");
  text(`Line ${"●".repeat(S.gear.line)}${"○".repeat(3 - S.gear.line)}  Reel ${"●".repeat(S.gear.reel)}${"○".repeat(3 - S.gear.reel)}  Rod ${"●".repeat(S.gear.rod)}${"○".repeat(3 - S.gear.rod)}`,
    px + 22, ty + 58, 14.5, faded, "left");
  text("Press B for the tackle shop →", px + pw / 2, py + ph - 18, 14.5, "#8c5a1d", "center", "italic");
}

// ---------- shop / help / catch / day-end overlays --------------------------------
function buyBait(i) {
  const bait = BAITS[i];
  if (i === 0) { S.bait = 0; say("Bread crumb it is. Free and cheerful.", 2.5); return; }
  if (S.coins < bait.price) { sfx.deny(); say(`Not enough coins for ${bait.name} (${bait.price}c).`, 2.5); return; }
  S.coins -= bait.price;
  S.baitStock[i] += 5;
  S.bait = i;
  sfx.buy();
  say(`Bought 5× ${bait.name}. Now baited with it.`, 3);
}
function buyGear(id) {
  const gear = GEAR.find((g) => g.id === id);
  const tier = S.gear[id];
  if (tier >= gear.max) { sfx.deny(); say(`${gear.name} is already top tier.`, 2.5); return; }
  const price = gear.prices[tier];
  if (S.coins < price) { sfx.deny(); say(`Not enough coins for ${gear.name} (${price}c).`, 2.5); return; }
  S.coins -= price;
  S.gear[id]++;
  sfx.buy();
  banner(`${gear.name} — tier ${S.gear[id]}`, 1.8);
}

function drawShop() {
  ctx.fillStyle = "rgba(6,14,22,0.55)";
  ctx.fillRect(0, 0, SCENE_W, H);
  const x = 108, y = 72, w = 700, h = 556;
  panel(x, y, w, h, "#f3e5c3", "#8c5a1d");
  const ink = "#3a2c18", faded = "#7a6748";
  text("THE TACKLE SHOP", x + w / 2, y + 46, 30, ink, "center", "bold");
  text(`"Fish first, spend second. You're doing it backwards, friend."   ·   Purse: ${S.coins} coins`,
    x + w / 2, y + 74, 15.5, faded, "center", "italic");
  text("BAIT — click to buy 5 and bait your hook", x + 36, y + 112, 15, "#8c5a1d", "left", "bold");
  BAITS.forEach((bait, i) => {
    const ry = y + 122 + i * 56;
    const active = S.bait === i;
    panel(x + 30, ry, w - 60, 50, active ? "#e8d9ae" : "#efe6cd", active ? "#8c5a1d" : "#c9b183");
    text(`${i + 1}`, x + 52, ry + 36, 18, faded, "center", "bold");
    text(bait.name, x + 78, ry + 25, 19, ink, "left", "bold");
    text(bait.blurb, x + 78, ry + 45, 14, faded, "left");
    const stock = S.baitStock[i] === Infinity ? "∞ in the tin" : `${S.baitStock[i]} in the tin`;
    text(stock, x + w - 170, ry + 34, 14.5, faded, "right");
    text(i === 0 ? "FREE" : `${bait.price}c`, x + w - 48, ry + 36, 19, S.coins >= bait.price ? "#8c5a1d" : "#b34a3c", "right", "bold");
    if (active) text("ON THE HOOK", x + 250, ry + 25, 13, "#5d7a3a", "left", "bold");
    S.clickZones.push({ x: x + 30, y: ry, w: w - 60, h: 50, action: () => buyBait(i) });
  });
  const gy = y + 122 + BAITS.length * 56 + 18;
  text("GEAR — permanent upgrades", x + 36, gy, 15, "#8c5a1d", "left", "bold");
  GEAR.forEach((gear, i) => {
    const ry = gy + 12 + i * 52;
    const tier = S.gear[gear.id];
    panel(x + 30, ry, w - 60, 46, "#efe6cd", "#c9b183");
    text(gear.name, x + 52, ry + 23, 18, ink, "left", "bold");
    text(gear.blurb, x + 52, ry + 41, 13.5, faded, "left");
    text("●".repeat(tier) + "○".repeat(gear.max - tier), x + w - 190, ry + 31, 17, "#8c5a1d", "right");
    text(tier >= gear.max ? "MAX" : `${gear.prices[tier]}c`, x + w - 48, ry + 32, 18,
      tier < gear.max && S.coins >= gear.prices[tier] ? "#8c5a1d" : "#b34a3c", "right", "bold");
    S.clickZones.push({ x: x + 30, y: ry, w: w - 60, h: 46, action: () => buyGear(gear.id) });
  });
  text("B or click outside to close · spots 1/2/3 work here too", x + w / 2, y + h - 20, 14.5, faded, "center", "italic");
}

function drawHelp() {
  ctx.fillStyle = "rgba(6,14,22,0.6)";
  ctx.fillRect(0, 0, SCENE_W, H);
  const x = 148, y = 96, w = 620, h = 500;
  panel(x, y, w, h, "#f3e5c3", "#8c5a1d");
  const ink = "#3a2c18";
  text("HOW TO FISH THE TIDELEDGER", x + w / 2, y + 48, 26, ink, "center", "bold");
  const lines = [
    ["CAST", "Hold SPACE (or mouse) to charge, release to throw. Far casts reach deep, rare fish; short casts stay safe in the shallows."],
    ["WAIT", "Watch the shadows gather. Nibbles dip the bobber — fakes. The real bite plunges it with a ! — press instantly. Fast presses earn a PERFECT HOOK."],
    ["FIGHT", "Fish run and rest in a rhythm. The ring tells you: green resting — hold to REEL. Amber — it is about to run. Red running — EASE OFF or the line snaps. Lean A/D against its veer."],
    ["LEDGER", "Every catch is counted and priced on the board. Fill the day's order for a bonus, then spend coins in the shop (B) on bait and gear."],
    ["DAY", "Dawn to night in five minutes. Species keep hours — emberfins at dusk, gilded bream at noon, crown sturgeon after dark. Spots 1/2/3 change the water."],
  ];
  let ly = y + 92;
  for (const [head, body] of lines) {
    text(head, x + 36, ly, 16, "#8c5a1d", "left", "bold");
    ly = wrap(body, x + 36, ly + 24, w - 72, 16, ink, 22) + 34;
  }
  text("H to close — tight lines.", x + w / 2, y + h - 24, 15, "#7a6748", "center", "italic");
}

function drawCaught() {
  const c = S.lastCatch;
  if (!c) return;
  const sp = SPECIES.find((s) => s.id === c.id) || SPECIES[0];
  const x = 218, y = 150, w = 480, h = 330;
  ctx.fillStyle = "rgba(6,14,22,0.42)";
  ctx.fillRect(0, 0, SCENE_W, H);
  panel(x, y, w, h, "#f7ecd2", RARITY[c.rarity].color);
  text(c.rarity >= 3 ? "★ A RARE CATCH ★" : "CAUGHT!", x + w / 2, y + 44, 24, "#8c5a1d", "center", "bold");
  // the fish, presented
  ctx.save();
  ctx.translate(x + w / 2, y + 138 + Math.sin(S.t * 2.6) * 5);
  ctx.rotate(Math.sin(S.t * 2.6) * 0.05);
  drawFish(0, 0, Math.min(310, 215 + c.kg * 11), sp, false, S.t * 7, 1);
  ctx.restore();
  text(c.name, x + w / 2, y + 232, 32, "#3a2c18", "center", "bold");
  text(`${RARITY[c.rarity].label} · ${c.kg.toFixed(2)} kg${" ★".repeat(c.stars)} · ${c.spot} at ${c.watch}`,
    x + w / 2, y + 260, 16.5, "#7a6748", "center");
  text(`Ledger entry #${S.catches.length} — worth +${c.value} coins`, x + w / 2, y + 290, 18, "#8c5a1d", "center", "bold");
  text("SPACE / click to cast again", x + w / 2, y + h - 18, 14.5, "#7a6748", "center", "italic");
}

function drawDayEnd() {
  ctx.fillStyle = "rgba(6,10,24,0.66)";
  ctx.fillRect(0, 0, SCENE_W, H);
  const x = 198, y = 110, w = 520, h = 470;
  panel(x, y, w, h, "#f3e5c3", "#8c5a1d");
  const ink = "#3a2c18", faded = "#7a6748";
  text(`DAY ${S.day} — THE LEDGER CLOSES`, x + w / 2, y + 52, 27, ink, "center", "bold");
  const best = [...S.catches].sort((a, b) => b.value - a.value)[0];
  const rows = [
    ["Fish caught", `${S.catches.length}`],
    ["Day's worth", `${dayValue()} coins`],
    ["Order", S.orderDone ? `filled (+${S.order.bonus}c)` : "unfilled"],
    ["Best catch", best ? `${best.name}, ${best.kg.toFixed(2)} kg (+${best.value}c)` : "—"],
    ["Escaped", `${S.escaped} (all time)`],
    ["Perfect hooks", `${S.perfectHooks} (all time)`],
    ["Purse", `${S.coins} coins`],
  ];
  let ry = y + 104;
  for (const [k, v] of rows) {
    text(k, x + 52, ry, 18, faded, "left");
    text(v, x + w - 52, ry, 18, ink, "right", "bold");
    ctx.strokeStyle = "rgba(160,130,84,0.35)";
    ctx.beginPath(); ctx.moveTo(x + 44, ry + 12); ctx.lineTo(x + w - 44, ry + 12); ctx.stroke();
    ry += 42;
  }
  text(S.catches.length >= 8 ? "A page worth framing. The town will talk." :
       S.catches.length >= 4 ? "An honest day's page." : "The fish kept their secrets today.",
    x + w / 2, ry + 16, 16.5, faded, "center", "italic");
  panel(x + w / 2 - 130, y + h - 74, 260, 48, "#8c5a1d", "#5d3d10");
  text("Begin day " + (S.day + 1) + "  (Enter)", x + w / 2, y + h - 43, 18, "#fff3d8", "center", "bold");
  S.clickZones.push({ x: x + w / 2 - 130, y: y + h - 74, w: 260, h: 48, action: () => nextDay() });
}

// ---------- input ---------------------------------------------------------------
function switchSpot(i) {
  if (S.mode === "fighting" || S.mode === "casting") { say("Not mid-fight — land this one first.", 2); return; }
  if (S.spot === i) return;
  S.spot = i;
  S.mode = "idle";
  S.bobber = null;
  S.shadows = [];
  banner(SPOTS[i].name.toUpperCase(), 1.6);
  say(SPOTS[i].blurb, 3.5);
  sfx.plip();
}

function pressAction() {
  ensureAudio();
  if (S.helpOpen) { S.helpOpen = false; return; }
  if (S.mode === "caught") { S.mode = "idle"; say("Cast again — the ledger has room.", 2.5); return; }
  if (S.mode === "dayend") return;
  if (S.mode === "bite") { hookFish(); return; }
  if (S.mode === "idle" && !S.shopOpen) startCharge();
}
function releaseAction() {
  if (S.mode === "charging") releaseCast();
}

window.addEventListener("keydown", (e) => {
  const k = e.key.toLowerCase();
  if (k === " ") e.preventDefault();
  if (e.repeat) return;
  S.keys[k] = true;
  ensureAudio();
  if (k === "m") { toggleMute(); return; }
  if (k === "h") { S.helpOpen = !S.helpOpen; return; }
  if (k === "b") { S.shopOpen = !S.shopOpen; return; }
  if (k === "enter" && S.mode === "dayend") { nextDay(); return; }
  if (["1", "2", "3"].includes(k)) {
    if (S.shopOpen) buyBait(parseInt(k, 10) - 1);
    else switchSpot(parseInt(k, 10) - 1);
    return;
  }
  if (k === "4" && S.shopOpen) { buyGear("line"); return; }
  if (k === "5" && S.shopOpen) { buyGear("reel"); return; }
  if (k === "6" && S.shopOpen) { buyGear("rod"); return; }
  if (k === " ") pressAction();
});
window.addEventListener("keyup", (e) => {
  const k = e.key.toLowerCase();
  S.keys[k] = false;
  if (k === " ") releaseAction();
});

function canvasPos(e) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (e.clientX - rect.left) / rect.width * W,
    y: (e.clientY - rect.top) / rect.height * H,
  };
}
canvas.addEventListener("pointerdown", (e) => {
  ensureAudio();
  const p = canvasPos(e);
  for (let i = S.clickZones.length - 1; i >= 0; i--) {
    const z = S.clickZones[i];
    if (p.x >= z.x && p.x <= z.x + z.w && p.y >= z.y && p.y <= z.y + z.h) { z.action(); return; }
  }
  if (S.shopOpen) { S.shopOpen = false; return; }
  S.mouseDown = true;
  pressAction();
});
window.addEventListener("pointerup", () => {
  if (S.mouseDown) { S.mouseDown = false; releaseAction(); }
});

// ---------- screenshot staging (?shot=1..4) --------------------------------------
// Real renders of the game's own code, posed at its best moments so the
// cover frame holds water, line, fish, counted catch and priced ledger.
function stageShot(n) {
  const addCatch = (id, kg, value, watch, stars) => {
    const sp = SPECIES.find((s) => s.id === id);
    S.catches.push({ name: sp.name, id, rarity: sp.rarity, kg, stars: stars || 0, value, spot: SPOTS[S.spot].name, watch, color: sp.body, fin: sp.fin, belly: sp.belly });
    S.bestKg = Math.max(S.bestKg, kg);
  };
  S.totalCatches = 0;
  if (n === 1) {
    // Cover: dusk at the pier, a lantern pike leaping on a taut line.
    S.spot = 1; S.day = 3; S.dayTime = 0.66; S.coins = 186; S.streak = 4;
    S.bait = 2; S.baitStock = [Infinity, 3, 4, 0]; S.gear = { line: 1, reel: 1, rod: 0 };
    addCatch("sprat", 0.32, 4, "Dawn");
    addCatch("emberfin", 1.18, 16, "Dawn", 1);
    addCatch("brassbream", 1.64, 21, "Noon", 1);
    addCatch("emberfin", 0.94, 13, "Noon");
    addCatch("lanternpike", 2.87, 44, "Dusk", 2);
    addCatch("velveteel", 1.92, 38, "Dusk", 1);
    S.order = { who: "The ferryman", want: "lanternpike", n: 2, bonus: 60, got: 1, line: "" };
    const sp = SPECIES.find((s) => s.id === "lanternpike");
    S.mode = "fighting";
    S.fish = { sp, kg: 3.41, stars: 2, value: 52, dist: 11.4, startDist: 34, tension: 67,
      state: "run", stateUntil: 1e9, veer: 1, x: 612, leap: 86, leapV: 120, perfect: true };
    say("IT'S RUNNING — ease off the reel!", 999);
    splash(612, WATER_Y, 22, 1.3);
    ripple(612, WATER_Y, 52);
  } else if (n === 2) {
    // Dawn in the shallows: the bite moment, shadows closing in.
    S.spot = 0; S.day = 3; S.dayTime = 0.1; S.coins = 74; S.streak = 2;
    S.bait = 1; S.baitStock = [Infinity, 6, 0, 0];
    addCatch("sprat", 0.41, 5, "Dawn");
    addCatch("emberfin", 1.32, 18, "Dawn", 1);
    S.order = { who: "Mira the baker", want: "emberfin", n: 2, bonus: 35, got: 1, line: "" };
    S.mode = "bite";
    S.bobber = { x: 648, y: WATER_Y, vx: 0, vy: 0, landed: true, zone: 1, power: 0.55, dip: 1 };
    S.biteWindow = 1e9;
    S.shadows = [
      { x: 590, y: WATER_Y + 58, dir: 1, speed: 20, size: 1.25, phase: 1.2, curious: true },
      { x: 716, y: WATER_Y + 84, dir: -1, speed: 16, size: 0.95, phase: 3.4, curious: true },
      { x: 470, y: WATER_Y + 130, dir: 1, speed: 14, size: 1.5, phase: 5.1, curious: false },
      { x: 800, y: WATER_Y + 150, dir: -1, speed: 12, size: 0.8, phase: 0.4, curious: false },
    ];
    say("IT BITES — press SPACE / click NOW!", 999);
    ripple(648, WATER_Y, 38);
    splash(648, WATER_Y, 12, 0.8);
  } else if (n === 3) {
    // Noon: the tackle shop over a busy ledger.
    S.spot = 1; S.day = 3; S.dayTime = 0.38; S.coins = 142; S.streak = 5;
    S.bait = 2; S.baitStock = [Infinity, 2, 5, 0]; S.gear = { line: 1, reel: 2, rod: 1 };
    addCatch("emberfin", 1.05, 14, "Dawn");
    addCatch("mossback", 2.21, 24, "Dawn", 1);
    addCatch("brassbream", 1.87, 25, "Noon", 2);
    addCatch("gilded", 1.74, 96, "Noon", 2);
    addCatch("sprat", 0.28, 3, "Noon");
    S.order = { who: "Sister Wren", want: "brassbream", n: 3, bonus: 55, got: 1, line: "" };
    S.mode = "idle";
    S.shopOpen = true;
    S.shadows = [
      { x: 540, y: WATER_Y + 96, dir: 1, speed: 15, size: 1.1, phase: 2.2, curious: false },
      { x: 760, y: WATER_Y + 150, dir: -1, speed: 13, size: 1.4, phase: 4.0, curious: false },
    ];
  } else if (n === 4) {
    // Night in the deep channel: a crown sturgeon, order filled.
    S.spot = 2; S.day = 3; S.dayTime = 0.86; S.coins = 412; S.streak = 7;
    S.bait = 3; S.baitStock = [Infinity, 0, 2, 3]; S.gear = { line: 2, reel: 2, rod: 1 };
    addCatch("brassbream", 1.44, 19, "Noon", 1);
    addCatch("lanternpike", 3.02, 47, "Dusk", 2);
    addCatch("velveteel", 2.36, 42, "Dusk", 1);
    addCatch("pearlcat", 3.88, 58, "Night", 2);
    addCatch("inkray", 4.61, 104, "Night", 2);
    addCatch("crown", 8.74, 268, "Night", 3);
    S.order = { who: "Captain Ivo", want: "pearlcat", n: 1, bonus: 80, got: 1, line: "" };
    S.orderDone = true;
    S.lastCatch = S.catches[S.catches.length - 1];
    S.mode = "caught";
    banner("ORDER COMPLETE  +80 coins", 999);
    S.shadows = [
      { x: 620, y: WATER_Y + 120, dir: -1, speed: 12, size: 1.6, phase: 1.8, curious: false },
      { x: 430, y: WATER_Y + 170, dir: 1, speed: 10, size: 1.0, phase: 3.9, curious: false },
    ];
    splash(DOCK_X + 70, WATER_Y, 20, 1.2);
  }
  S.totalCatches = S.catches.length;
}
if (SHOT) stageShot(SHOT);

// ---------- main loop --------------------------------------------------------------
let lastMs = performance.now();
function frame(nowMs) {
  const dt = clamp((nowMs - lastMs) / 1000, 0, 0.05);
  lastMs = nowMs;
  update(dt);
  ctx.clearRect(0, 0, W, H);
  drawScene();
  drawHUD();
  drawLedger();
  if (S.shopOpen) drawShop();
  if (S.helpOpen) drawHelp();
  if (S.mode === "caught") drawCaught();
  if (S.mode === "dayend") drawDayEnd();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
