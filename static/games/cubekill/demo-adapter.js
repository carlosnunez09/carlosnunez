/**
 * CubeKill offline demo adapter
 *
 * Drop-in replacement for network-adapter.js (Socket.io) that exposes the
 * same p5LiveMedia-compatible API, but instead of talking to a server it
 * simulates a bot opponent inside the page.
 *
 * The game opens three channels with the room code as name:
 *   combo       -> world channel  (host sends boxes/walls/player/bullets)
 *   combo + "1" -> player channel (joiner sends its player/bullets)
 *   combo + "2" -> score channel  (host sends {winner, score})
 *
 * Host mode  (menuindex 1): the bot plays the joiner. The host's own code does
 *   the physics, hit detection and scoring.
 * Join mode  (menuindex 3): the bot plays the host. This file generates the
 *   world, moves it, and does the hit detection the host would do.
 */
(function () {
  "use strict";

  // ---------------------------------------------------------------- helpers
  const BULLET_SPEED = 10; // px per frame, same as the game
  const BULLET_LIFE = 140; // frames, same as the game
  const PLAYER_HALF = 10; // players are 20x20
  const BULLET_HALF = 5; // bullets are 10x10

  const rand = (a, b) => a + Math.random() * (b - a);
  const randInt = (a, b) => Math.floor(rand(a, b + 1));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const deg = (r) => (r * 180) / Math.PI;
  const rad = (d) => (d * Math.PI) / 180;

  function arena() {
    const w = typeof window.width === "number" && window.width > 0 ? window.width : window.innerWidth;
    const h = typeof window.height === "number" && window.height > 0 ? window.height : window.innerHeight;
    return { w, h };
  }

  function currentMode() {
    // `menuindex` is a top-level `let` in sketch.js: visible here by name.
    try {
      // eslint-disable-next-line no-undef
      if (typeof menuindex !== "undefined") return menuindex === 3 ? "join" : "host";
    } catch (e) {
      /* ignore */
    }
    return "host";
  }

  function parse(data) {
    if (typeof data !== "string") return data;
    try {
      return JSON.parse(data);
    } catch (e) {
      return null;
    }
  }

  // point inside a (possibly rotated) wall rectangle {x,y,w,h,r}
  function insideWall(px, py, wall, pad) {
    if (!wall || typeof wall.x !== "number") return false;
    const a = rad(-(wall.r || 0));
    const dx = px - wall.x;
    const dy = py - wall.y;
    const lx = dx * Math.cos(a) - dy * Math.sin(a);
    const ly = dx * Math.sin(a) + dy * Math.cos(a);
    return Math.abs(lx) < wall.w / 2 + pad && Math.abs(ly) < wall.h / 2 + pad;
  }

  function overlaps(ax, ay, bx, by, reach) {
    return Math.abs(ax - bx) < reach && Math.abs(ay - by) < reach;
  }

  // ---------------------------------------------------------------- the bot
  class Bot {
    constructor() {
      const { w, h } = arena();
      this.x = rand(w * 0.15, w * 0.85);
      this.y = rand(h * 0.15, h * 0.85);
      this.r = 0;
      this.speed = 2.4; // a bit slower than the player's 3
      this.waypoint = null;
      this.bullets = []; // {x, y, vx, vy, life}
      this.cooldown = randInt(120, 180); // frames before the first burst (time to get oriented)
      this.burstLeft = 0;
      this.burstGap = 0;
      this.aimError = 0;
      this.targetHistory = []; // for reaction delay
      this.reactionDelay = 14; // frames
      this.frozen = 0; // frames of "respawning" after a point
    }

    respawn(avoid) {
      const { w, h } = arena();
      for (let tries = 0; tries < 20; tries++) {
        this.x = rand(60, w - 60);
        this.y = rand(60, h - 60);
        if (!avoid || Math.hypot(this.x - avoid.x, this.y - avoid.y) > Math.min(w, h) * 0.35) break;
      }
      this.bullets = [];
      this.burstLeft = 0;
      this.cooldown = randInt(70, 120);
      this.waypoint = null;
      this.targetHistory = [];
      this.frozen = 30;
    }

    pickWaypoint(target) {
      const { w, h } = arena();
      const keep = Math.min(w, h) * 0.3; // preferred distance from the player
      for (let tries = 0; tries < 12; tries++) {
        const p = { x: rand(50, w - 50), y: rand(50, h - 70) };
        if (!target || Math.hypot(p.x - target.x, p.y - target.y) > keep) return p;
      }
      return { x: rand(50, w - 50), y: rand(50, h - 70) };
    }

    step(target, walls) {
      const { w, h } = arena();

      // remember where the target was (bot reacts to the past, not the present)
      if (target && typeof target.x === "number") {
        this.targetHistory.push({ x: target.x, y: target.y });
        if (this.targetHistory.length > 60) this.targetHistory.shift();
      }
      const seen = this.targetHistory.length
        ? this.targetHistory[Math.max(0, this.targetHistory.length - 1 - this.reactionDelay)]
        : null;

      // ---- movement: wander between waypoints, back off if too close
      if (this.frozen > 0) {
        this.frozen--;
      } else {
        if (!this.waypoint || Math.hypot(this.waypoint.x - this.x, this.waypoint.y - this.y) < 12 || Math.random() < 0.004) {
          this.waypoint = this.pickWaypoint(seen);
        }
        let vx = this.waypoint.x - this.x;
        let vy = this.waypoint.y - this.y;
        const len = Math.hypot(vx, vy) || 1;
        vx = (vx / len) * this.speed;
        vy = (vy / len) * this.speed;
        if (seen) {
          const dx = this.x - seen.x;
          const dy = this.y - seen.y;
          const d = Math.hypot(dx, dy) || 1;
          const tooClose = Math.min(w, h) * 0.22;
          if (d < tooClose) {
            vx += (dx / d) * this.speed * 0.8;
            vy += (dy / d) * this.speed * 0.8;
          }
        }
        // a little jitter so it does not look robotic
        vx += rand(-0.4, 0.4);
        vy += rand(-0.4, 0.4);
        this.x = clamp(this.x + vx, 30, w - 30);
        this.y = clamp(this.y + vy, 30, h - 50);
      }

      // ---- aim (with reaction delay + inaccuracy)
      if (seen) {
        const want = deg(Math.atan2(seen.y - this.y, seen.x - this.x));
        if (Math.random() < 0.05) this.aimError = rand(-11, 11);
        let diff = ((want + this.aimError - this.r + 540) % 360) - 180;
        this.r += clamp(diff, -6, 6); // limited turn speed
        this.r = ((this.r + 540) % 360) - 180;
      }

      // ---- shooting: short bursts with a cooldown
      if (this.frozen <= 0 && seen) {
        if (this.burstLeft > 0) {
          if (--this.burstGap <= 0) {
            this.fire();
            this.burstLeft--;
            this.burstGap = 5;
          }
        } else if (--this.cooldown <= 0) {
          const dist = Math.hypot(seen.x - this.x, seen.y - this.y);
          if (dist < Math.max(w, h) * 0.8) {
            this.burstLeft = randInt(2, 4);
            this.burstGap = 0;
            this.aimError = rand(-11, 11);
          }
          this.cooldown = randInt(70, 140);
        }
      }

      // ---- bullets
      for (const b of this.bullets) {
        b.x += b.vx;
        b.y += b.vy;
        b.life--;
        if (b.x < -20 || b.y < -20 || b.x > w + 20 || b.y > h + 20) b.life = 0;
        if (walls) {
          for (const wall of walls) {
            if (insideWall(b.x, b.y, wall, 0)) {
              b.life = 0;
              break;
            }
          }
        }
      }
      this.bullets = this.bullets.filter((b) => b.life > 0);
    }

    fire() {
      const a = rad(this.r);
      this.bullets.push({
        x: this.x + Math.cos(a) * 16,
        y: this.y + Math.sin(a) * 16,
        vx: Math.cos(a) * BULLET_SPEED,
        vy: Math.sin(a) * BULLET_SPEED,
        life: BULLET_LIFE,
      });
    }

    packet() {
      return {
        player: { x: this.x, y: this.y, r: this.r },
        bulletsX: this.bullets.map((b) => b.x),
        bulletsy: this.bullets.map((b) => b.y),
        lifebullet: this.bullets.map((b) => b.life),
      };
    }
  }

  // ---------------------------------------------------------- the fake world
  // Used in join mode, where the bot is the host and owns the world.
  class FakeWorld {
    constructor() {
      const { w, h } = arena();
      this.t = 0;
      this.boxes = [];
      const n = randInt(60, 120);
      for (let i = 0; i < n; i++) this.boxes.push(this.newBox(w, h));
      this.walls = [
        { x: rand(0, w), y: rand(h * 0.1, h * 0.9), w: w + 60, h: 20, r: 0 },
        { x: rand(0, w), y: rand(h * 0.1, h * 0.9), w: w + 20, h: 20, r: 0 },
        { x: 60, y: rand(0, h), w: 20, h: h - 20, r: 0 },
        { x: w + 10, y: rand(0, h), w: 20, h: h + 20, r: 0 },
      ];
      this.wallBase = this.walls.map((wl) => ({ x: wl.x, y: wl.y }));
    }

    newBox(w, h) {
      return {
        bx: rand(0, w),
        by: rand(0, h),
        r: rand(0, 360),
        phase: rand(0, Math.PI * 2),
        amp: rand(2, 10),
        spin: rand(-0.4, 0.4),
      };
    }

    shuffle() {
      const { w, h } = arena();
      for (const b of this.boxes) {
        b.bx = rand(0, w);
        b.by = rand(0, h);
      }
      for (let i = 0; i < this.walls.length; i++) {
        const p = { x: i >= 2 ? this.walls[i].x : rand(0, w), y: rand(0, h) };
        if (i < 2) p.y = rand(h * 0.1, h * 0.9);
        this.walls[i].x = p.x;
        this.walls[i].y = p.y;
        this.wallBase[i] = { x: p.x, y: p.y };
      }
    }

    step() {
      this.t++;
      for (const b of this.boxes) b.r += b.spin;
      // walls drift slowly up and down, like the host's dynamic walls do
      for (let i = 0; i < this.walls.length; i++) {
        if (i === 1) continue; // the host's walls[1] is static
        const base = this.wallBase[i];
        if (i < 2) this.walls[i].y = base.y + Math.sin(this.t / 140 + i) * 25;
        else this.walls[i].y = base.y + Math.sin(this.t / 180 + i) * 20;
      }
    }

    boxPos(b) {
      return {
        x: b.bx + Math.sin(this.t / 90 + b.phase) * b.amp,
        y: b.by + Math.cos(this.t / 110 + b.phase) * b.amp,
      };
    }

    packet(bot) {
      const bp = this.boxes.map((b) => this.boxPos(b));
      const p = bot.packet();
      return {
        bulletsy: p.bulletsy,
        bulletsX: p.bulletsX,
        lifebullet: p.lifebullet,
        boxesX: bp.map((q) => q.x),
        boxesY: bp.map((q) => q.y),
        boxesRot: this.boxes.map((b) => b.r),
        player: p.player,
        walls: this.walls.map((wl) => ({ x: wl.x, y: wl.y, w: wl.w, h: wl.h, r: wl.r })),
      };
    }
  }

  // ------------------------------------------------------- shared simulator
  const sim = {
    mode: null,
    bot: null,
    world: null,
    channels: { world: null, player: null, score: null },
    lastHostWorld: null, // host mode: latest world state the host sent
    lastJoiner: null, // join mode: latest player/bullets the joiner sent
    score: { j: 0, h: 0 },
    grace: 0, // frames after a point where no hits count

    ensure() {
      if (this.mode) return;
      this.mode = currentMode();
      this.bot = new Bot();
      if (this.mode === "join") this.world = new FakeWorld();
      document.documentElement.classList.add("cubekill-playing");
      console.log("[demo] CubeKill offline demo started in " + this.mode + " mode (bot opponent)");
    },

    deliver(channel, payload) {
      const ch = this.channels[channel];
      if (!ch) return;
      const msg = JSON.stringify(payload);
      queueMicrotask(() => ch.emit("data", msg, "demo-bot"));
    },

    // host mode: the host just sent its world state
    onHostWorld(d) {
      if (!d) return;
      this.lastHostWorld = d;
      this.bot.step(d.player, d.walls);
      this.deliver("player", this.bot.packet());
    },

    // host mode: the host scored a point (its own code did the hit detection)
    onHostScore(d) {
      const target = this.lastHostWorld && this.lastHostWorld.player;
      this.bot.respawn(target);
    },

    // join mode: the joiner just sent its player and bullets
    onJoiner(d) {
      if (!d) return;
      this.lastJoiner = d;
      this.world.step();
      this.bot.step(d.player, this.world.walls);

      if (this.grace > 0) {
        this.grace--;
      } else {
        this.checkHits(d);
      }
      this.deliver("world", this.world.packet(this.bot));
    },

    checkHits(d) {
      const me = d.player;
      // joiner bullets vs bot (host player)
      const bx = d.bulletsX || [];
      const by = d.bulletsy || [];
      const bl = d.lifebullet || [];
      for (let i = 0; i < bx.length; i++) {
        if (bl[i] !== undefined && bl[i] <= 0) continue;
        if (overlaps(bx[i], by[i], this.bot.x, this.bot.y, PLAYER_HALF + BULLET_HALF)) {
          this.point(2);
          return;
        }
      }
      // bot bullets vs joiner
      if (me && typeof me.x === "number") {
        for (const b of this.bot.bullets) {
          if (overlaps(b.x, b.y, me.x, me.y, PLAYER_HALF + BULLET_HALF)) {
            this.point(1);
            return;
          }
        }
      }
    },

    // winner 1 = host (bot) wins, 2 = joiner (you) wins
    point(winner) {
      if (winner === 1) this.score.h++;
      else this.score.j++;
      this.world.shuffle();
      this.bot.respawn(this.lastJoiner && this.lastJoiner.player);
      this.grace = 45; // let the joiner's stale bullets clear out
      this.deliver("score", { winner, score: { j: this.score.j, h: this.score.h } });
    },
  };

  // ------------------------------------------------------- p5LiveMedia API
  class DemoLiveMedia {
    constructor(p5Instance, type, stream, roomCode) {
      this.type = type;
      this.roomCode = String(roomCode == null ? "" : roomCode);
      this.callbacks = { data: [], disconnect: [], connect: [] };
      if (this.roomCode.endsWith("1")) this.channel = "player";
      else if (this.roomCode.endsWith("2")) this.channel = "score";
      else this.channel = "world";
      sim.ensure();
      sim.channels[this.channel] = this;
    }

    on(eventType, callback) {
      if (this.callbacks[eventType]) this.callbacks[eventType].push(callback);
    }

    emit(eventType, ...args) {
      for (const cb of this.callbacks[eventType] || []) {
        try {
          cb(...args);
        } catch (err) {
          console.error("[demo] error in " + eventType + " callback:", err);
        }
      }
    }

    // the game sends; the bot (the "other side") receives
    send(data) {
      const d = parse(data);
      if (sim.mode === "host") {
        if (this.channel === "world") sim.onHostWorld(d);
        else if (this.channel === "score") sim.onHostScore(d);
        // the host's own player-channel sends are not needed by the bot
      } else {
        if (this.channel === "player") sim.onJoiner(d);
        // the joiner never sends on the world or score channels
      }
    }

    disconnect() {}

    isConnected() {
      return true;
    }
  }

  window.p5LiveMedia = DemoLiveMedia;
  window.CloudNetworkAdapter = DemoLiveMedia;
  window.cubeKillDemo = sim; // handy for debugging
})();
