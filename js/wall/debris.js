/* Chips and dust that fall when the wall gives way. A 2D canvas laid over the
   WebGL wall: a handful of polygons under gravity plus a few soft dust puffs.
   Time-based and short-lived; the loop stops itself when nothing is left. */

const GRAVITY = 2300;          // px / s²
const MAX_PIECES = 90;

const PALETTES = {
  plaster: ['#b9b6b0', '#a8a59f', '#cfccc6', '#8f8c86'],
  brick: ['#b4521f', '#9c4217', '#c8642a', '#7e3412'],
};

function shard(random) {
  const sides = 4 + Math.floor(random() * 3);
  const points = [];
  for (let i = 0; i < sides; i += 1) {
    const angle = (i / sides) * Math.PI * 2 + random() * 0.6;
    const radius = 0.55 + random() * 0.45;
    points.push([Math.cos(angle) * radius, Math.sin(angle) * radius * (0.6 + random() * 0.4)]);
  }
  return points;
}

export class Debris {
  constructor(canvas) {
    this.canvas = canvas;
    this.context = canvas.getContext('2d');
    this.pieces = [];
    this.puffs = [];
    this.frame = 0;
    this.last = 0;
    this.ratio = 1;
    this.tick = this.tick.bind(this);
  }

  resize() {
    const { canvas } = this;
    this.ratio = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(canvas.clientWidth * this.ratio);
    canvas.height = Math.round(canvas.clientHeight * this.ratio);
  }

  /* x, y: centre in CSS pixels; radius: how far from the centre pieces start. */
  burst({ x, y, radius, count, kind = 'plaster', dust = true }) {
    const palette = PALETTES[kind] || PALETTES.plaster;
    const room = MAX_PIECES - this.pieces.length;
    for (let i = 0; i < Math.min(count, room); i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const distance = radius * (0.35 + Math.random() * 0.75);
      const size = (kind === 'brick' ? 9 : 5) + Math.random() * (kind === 'brick' ? 16 : 13);
      this.pieces.push({
        x: x + Math.cos(angle) * distance,
        y: y + Math.sin(angle) * distance * 0.8,
        vx: Math.cos(angle) * (40 + Math.random() * 190),
        vy: -60 - Math.random() * 260,
        spin: (Math.random() - 0.5) * 9,
        angle: Math.random() * Math.PI,
        size,
        shape: shard(Math.random),
        colour: palette[Math.floor(Math.random() * palette.length)],
        delay: Math.random() * 0.22,
      });
    }
    if (dust) {
      for (let i = 0; i < 5; i += 1) {
        const angle = Math.random() * Math.PI * 2;
        this.puffs.push({
          x: x + Math.cos(angle) * radius * 0.6,
          y: y + Math.sin(angle) * radius * 0.5,
          vx: Math.cos(angle) * 26,
          vy: 14 + Math.random() * 22,
          radius: radius * (0.35 + Math.random() * 0.4),
          life: 0,
          span: 1.1 + Math.random() * 0.9,
          warm: kind === 'brick',
        });
      }
    }
    if (!this.frame) {
      this.last = performance.now();
      this.frame = requestAnimationFrame(this.tick);
    }
  }

  tick(now) {
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    const { context, canvas, ratio } = this;
    const height = canvas.height / ratio;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, canvas.width, canvas.height);

    this.puffs = this.puffs.filter((puff) => puff.life < puff.span);
    this.puffs.forEach((puff) => {
      puff.life += dt;
      puff.x += puff.vx * dt;
      puff.y += puff.vy * dt;
      const t = puff.life / puff.span;
      const radius = puff.radius * (0.5 + t * 1.3);
      const alpha = 0.2 * Math.max(0, Math.sin(Math.PI * Math.min(1, t))) ** 1.2;
      const gradient = context.createRadialGradient(puff.x, puff.y, 0, puff.x, puff.y, radius);
      const tone = puff.warm ? '201, 170, 150' : '196, 192, 184';
      gradient.addColorStop(0, `rgba(${tone}, ${alpha})`);
      gradient.addColorStop(1, `rgba(${tone}, 0)`);
      context.fillStyle = gradient;
      context.fillRect(puff.x - radius, puff.y - radius, radius * 2, radius * 2);
    });

    this.pieces = this.pieces.filter((piece) => piece.y < height + 60);
    this.pieces.forEach((piece) => {
      if (piece.delay > 0) { piece.delay -= dt; return; }
      piece.vy += GRAVITY * dt;
      piece.x += piece.vx * dt;
      piece.y += piece.vy * dt;
      piece.angle += piece.spin * dt;
      context.save();
      context.translate(piece.x, piece.y);
      context.rotate(piece.angle);
      context.beginPath();
      piece.shape.forEach(([px, py], index) => {
        if (index === 0) context.moveTo(px * piece.size, py * piece.size);
        else context.lineTo(px * piece.size, py * piece.size);
      });
      context.closePath();
      context.fillStyle = piece.colour;
      context.fill();
      context.clip();
      context.fillStyle = 'rgba(0, 0, 0, 0.18)';
      context.fillRect(-piece.size, 0, piece.size * 2, piece.size);
      context.restore();
    });

    if (this.pieces.length || this.puffs.length) {
      this.frame = requestAnimationFrame(this.tick);
    } else {
      this.frame = 0;
      context.clearRect(0, 0, canvas.width, canvas.height);
    }
  }
}
