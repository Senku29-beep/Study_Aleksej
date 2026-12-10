import { useEffect, useRef, useState } from 'react';
import { playSound } from '../utils/helpers';

interface WinterOverlayProps {
  active: boolean;
  soundEnabled?: boolean;
}

interface Flake {
  x: number;
  y: number;
  r: number;
  vy: number;
  vx: number;
  phase: number;
  opacity: number;
}

interface SprayParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  r: number;
}

export function WinterOverlay({ active, soundEnabled = false }: WinterOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const plowElRef = useRef<HTMLButtonElement>(null);
  const dispatchSweepRef = useRef<(() => void) | null>(null);
  const jumpTimerRef = useRef<number | null>(null);
  const [treeSparkle, setTreeSparkle] = useState(false);
  const [snowmanJump, setSnowmanJump] = useState(false);

  useEffect(() => {
    return () => {
      if (jumpTimerRef.current !== null) {
        window.clearTimeout(jumpTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!active) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let rafId = 0;
    let width = window.innerWidth;
    let height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const BIN_W = 6;
    let bins = Math.ceil(width / BIN_W) + 2;
    let snowBank = new Float32Array(bins);

    const seedBank = () => {
      for (let i = 0; i < snowBank.length; i++) {
        snowBank[i] = 7 + Math.sin(i * 0.14) * 2.5 + Math.cos(i * 0.05) * 2;
      }
    };
    seedBank();

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const nextBins = Math.ceil(width / BIN_W) + 2;
      const nextBank = new Float32Array(nextBins);
      for (let i = 0; i < nextBins; i++) {
        nextBank[i] = snowBank[i] ?? 8;
      }
      bins = nextBins;
      snowBank = nextBank;
    };
    resize();
    window.addEventListener('resize', resize);

    const flakeCount = reducedMotion ? 28 : Math.min(110, Math.max(55, Math.floor(width / 16)));
    const flakes: Flake[] = Array.from({ length: flakeCount }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 1.2 + Math.random() * 2.6,
      vy: 0.45 + Math.random() * 0.95,
      vx: (Math.random() - 0.5) * 0.35,
      phase: Math.random() * Math.PI * 2,
      opacity: 0.42 + Math.random() * 0.48,
    }));

    const sprays: SprayParticle[] = [];

    // Snowplow state (drives across bottom clearing snowBank)
    const PLOW_W = 112;
    let plowState: 'idle' | 'sweeping' = 'sweeping';
    let plowDir: 1 | -1 = 1;
    let plowX = -PLOW_W - 20;
    let idleTimerSec = 0;
    let lastTs = performance.now();

    const triggerSweep = () => {
      if (plowState === 'sweeping') return;
      plowState = 'sweeping';
      plowDir = plowDir === 1 ? -1 : 1;
      plowX = plowDir === 1 ? -PLOW_W - 24 : width + 24;
      idleTimerSec = 0;
    };
    dispatchSweepRef.current = triggerSweep;

    const frame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const isDark = document.documentElement.classList.contains('dark');
      ctx.clearRect(0, 0, width, height);

      // 1. Update & draw falling snowflakes
      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i];
        if (!reducedMotion) {
          f.phase += dt * 1.4;
          f.x += f.vx + Math.sin(f.phase) * 0.35;
          f.y += f.vy * (dt * 60);
        }

        if (f.y >= height - 6) {
          // Accumulate into bottom snowbank
          const binIdx = Math.max(0, Math.min(bins - 1, Math.floor(f.x / BIN_W)));
          snowBank[binIdx] = Math.min(22, snowBank[binIdx] + 0.45);
          if (binIdx > 0) snowBank[binIdx - 1] = Math.min(22, snowBank[binIdx - 1] + 0.2);
          if (binIdx + 1 < bins) snowBank[binIdx + 1] = Math.min(22, snowBank[binIdx + 1] + 0.2);

          f.y = -6;
          f.x = Math.random() * width;
        }
        if (f.x < -8) f.x = width + 8;
        if (f.x > width + 8) f.x = -8;

        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = isDark
          ? `rgba(241, 245, 249, ${f.opacity})`
          : `rgba(148, 197, 248, ${Math.min(0.95, f.opacity + 0.15)})`;
        ctx.fill();
      }

      // Gentle passive snow accumulation across the bottom aligned with 7-minute sweep cycle
      if (!reducedMotion) {
        const accRate = dt * 0.035;
        for (let i = 0; i < bins; i++) {
          if (snowBank[i] < 15) snowBank[i] = Math.min(15, snowBank[i] + accRate);
        }
      }

      // 2. Update Snowplow position & clear snowBank
      if (!reducedMotion) {
        if (plowState === 'sweeping') {
          const speed = 135; // px/sec
          plowX += plowDir * speed * dt;

          // Blade leading edge clears snow columns
          const bladeX = plowDir === 1 ? plowX + PLOW_W - 6 : plowX + 6;
          const startBin = Math.max(0, Math.floor((bladeX - 18) / BIN_W));
          const endBin = Math.min(bins - 1, Math.ceil((bladeX + 18) / BIN_W));
          let clearedSnow = 0;
          for (let b = startBin; b <= endBin; b++) {
            if (snowBank[b] > 1.5) {
              clearedSnow += snowBank[b] - 1.5;
              snowBank[b] = 1.5;
            }
          }

          // Emit snow spray particles from blade when clearing snow
          if (clearedSnow > 1 || Math.random() < 0.45) {
            const count = clearedSnow > 2 ? 3 : 1;
            for (let s = 0; s < count; s++) {
              sprays.push({
                x: bladeX + (Math.random() - 0.5) * 6,
                y: height - 10 - Math.random() * 6,
                vx: plowDir * (25 + Math.random() * 65),
                vy: -(40 + Math.random() * 75),
                life: 0,
                maxLife: 0.45 + Math.random() * 0.35,
                r: 1.5 + Math.random() * 2.2,
              });
            }
          }

          if (
            (plowDir === 1 && plowX > width + 36) ||
            (plowDir === -1 && plowX < -PLOW_W - 36)
          ) {
            plowState = 'idle';
            idleTimerSec = 0;
          }
        } else {
          idleTimerSec += dt;
          // Auto-sweep every 7 minutes (within requested 5-10 min window)
          const SWEEP_INTERVAL_SEC = 420;
          if (idleTimerSec >= SWEEP_INTERVAL_SEC) {
            triggerSweep();
          }
        }
      }

      // Sync DOM Snowplow truck transform at 60fps
      if (plowElRef.current) {
        if (reducedMotion) {
          plowElRef.current.style.opacity = '0';
        } else {
          plowElRef.current.style.opacity = plowState === 'sweeping' ? '1' : '0';
          plowElRef.current.style.transform = `translate3d(${plowX.toFixed(1)}px, 0, 0) scaleX(${plowDir})`;
        }
      }

      // 3. Draw bottom snowbank contour
      ctx.beginPath();
      ctx.moveTo(0, height);
      for (let i = 0; i < bins; i++) {
        const bx = i * BIN_W;
        const by = height - snowBank[i];
        if (i === 0) ctx.lineTo(bx, by);
        else {
          const prevX = (i - 1) * BIN_W;
          const prevY = height - snowBank[i - 1];
          const midX = (prevX + bx) * 0.5;
          const midY = (prevY + by) * 0.5;
          ctx.quadraticCurveTo(prevX, prevY, midX, midY);
        }
      }
      ctx.lineTo(width, height);
      ctx.closePath();

      const grad = ctx.createLinearGradient(0, height - 22, 0, height);
      if (isDark) {
        grad.addColorStop(0, 'rgba(241, 245, 249, 0.92)');
        grad.addColorStop(1, 'rgba(203, 213, 225, 0.96)');
      } else {
        grad.addColorStop(0, 'rgba(255, 255, 255, 0.96)');
        grad.addColorStop(1, 'rgba(219, 234, 254, 0.98)');
      }
      ctx.fillStyle = grad;
      ctx.fill();

      // Subtle icy ridge outline along snowbank top
      ctx.strokeStyle = isDark ? 'rgba(186, 230, 253, 0.45)' : 'rgba(147, 197, 253, 0.65)';
      ctx.lineWidth = 1;
      ctx.stroke();

      // 4. Update & draw snow spray particles from plow blade
      for (let i = sprays.length - 1; i >= 0; i--) {
        const p = sprays[i];
        p.life += dt;
        if (p.life >= p.maxLife) {
          sprays.splice(i, 1);
          continue;
        }
        p.vy += 170 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        const alpha = 1 - p.life / p.maxLife;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = isDark
          ? `rgba(248, 250, 252, ${alpha * 0.9})`
          : `rgba(255, 255, 255, ${alpha * 0.95})`;
        ctx.fill();
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      dispatchSweepRef.current = null;
    };
  }, [active]);

  if (!active) return null;

  return (
    <div className="pointer-events-none fixed inset-0 z-20 overflow-hidden" aria-hidden="true">
      {/* Snowfall + Snowdrift + Spray Canvas */}
      <canvas ref={canvasRef} className="block h-full w-full" />

      {/* Festive Corner: Snowman & Christmas Tree (shifted left so Focus button never overlaps) */}
      <div className="pointer-events-none fixed right-28 bottom-1 flex items-end gap-2 sm:right-36">
        {/* Snowman */}
        <button
          type="button"
          onClick={() => {
            setSnowmanJump(true);
            playSound('check', soundEnabled);
            if (jumpTimerRef.current !== null) window.clearTimeout(jumpTimerRef.current);
            jumpTimerRef.current = window.setTimeout(() => setSnowmanJump(false), 600);
            dispatchSweepRef.current?.();
          }}
          title="Нажми, чтобы позвать снегоуборщик (авто-выезд каждые ~7 мин)"
          className={`pointer-events-auto origin-bottom cursor-pointer transition-transform duration-300 hover:scale-105 focus:outline-none ${
            snowmanJump ? '-translate-y-2 scale-105' : ''
          }`}
        >
          <svg width="58" height="74" viewBox="0 0 64 82" fill="none">
            {/* Ground shadow */}
            <ellipse cx="32" cy="78" rx="19" ry="3.5" fill="rgba(15,23,42,0.16)" />
            {/* Stick arms */}
            <path d="M18 46 L5 37 M9 40 L6 33" stroke="#78350F" strokeWidth="2.4" strokeLinecap="round" />
            <path d="M46 46 L59 37 M55 40 L58 33" stroke="#78350F" strokeWidth="2.4" strokeLinecap="round" />
            {/* Bottom snowball */}
            <circle cx="32" cy="61" r="16" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="1.2" />
            <circle cx="32" cy="56" r="1.6" fill="#334155" />
            <circle cx="32" cy="63" r="1.6" fill="#334155" />
            {/* Middle snowball */}
            <circle cx="32" cy="42" r="12" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1.2" />
            {/* Cozy scarf */}
            <path d="M22 33 Q32 37 42 33 L43 37 Q32 41 21 37 Z" fill="#E11D48" />
            <path d="M37 35 L42 46 L37 47 L34 36 Z" fill="#BE123C" />
            {/* Head */}
            <circle cx="32" cy="24" r="9.5" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1.2" />
            {/* Eyes */}
            <circle cx="28.8" cy="22" r="1.3" fill="#0F172A" />
            <circle cx="35.2" cy="22" r="1.3" fill="#0F172A" />
            {/* Carrot nose */}
            <polygon points="32,24 41,25.6 32,27" fill="#F97316" />
            {/* Smile dots */}
            <circle cx="29" cy="28.2" r="0.8" fill="#334155" />
            <circle cx="31" cy="29" r="0.8" fill="#334155" />
            <circle cx="33.2" cy="29" r="0.8" fill="#334155" />
            <circle cx="35" cy="28.2" r="0.8" fill="#334155" />
            {/* Winter Bucket / Top Hat */}
            <rect x="21" y="13.5" width="22" height="3" rx="1.5" fill="#1E293B" />
            <rect x="24" y="4.5" width="16" height="9.5" rx="2" fill="#0F172A" />
            <rect x="24" y="11" width="16" height="2.4" fill="#10B981" />
          </svg>
        </button>

        {/* Christmas Tree */}
        <button
          type="button"
          onClick={() => {
            setTreeSparkle((s) => !s);
            playSound('success', soundEnabled);
          }}
          title="Новогодняя ёлка — нажми для гирлянды"
          className="pointer-events-auto origin-bottom cursor-pointer transition-transform duration-300 hover:scale-105 focus:outline-none"
        >
          <svg width="78" height="104" viewBox="0 0 86 114" fill="none">
            {/* Soft tree glow */}
            <ellipse cx="43" cy="109" rx="26" ry="4" fill="rgba(15,23,42,0.18)" />
            {/* Gifts under tree */}
            <rect x="18" y="96" width="12" height="11" rx="1.5" fill="#EF4444" />
            <rect x="23" y="96" width="2" height="11" fill="#FDE047" />
            <rect x="57" y="98" width="11" height="9" rx="1.5" fill="#3B82F6" />
            <rect x="61.5" y="98" width="2" height="9" fill="#F8FAFC" />
            {/* Trunk */}
            <rect x="37" y="94" width="12" height="14" rx="2" fill="#78350F" />
            {/* Bottom Pine Tier */}
            <path d="M10 95 L43 57 L76 95 Z" fill="#15803D" />
            <path d="M14 95 Q28 91 43 94 Q58 91 72 95" stroke="#F8FAFC" strokeWidth="2.6" strokeLinecap="round" fill="none" />
            {/* Middle Pine Tier */}
            <path d="M17 72 L43 38 L69 72 Z" fill="#16A34A" />
            <path d="M21 71 Q32 67 43 70 Q54 67 65 71" stroke="#F8FAFC" strokeWidth="2.4" strokeLinecap="round" fill="none" />
            {/* Top Pine Tier */}
            <path d="M25 48 L43 18 L61 48 Z" fill="#22C55E" />
            <path d="M28 47 Q35 44 43 46 Q51 44 58 47" stroke="#F8FAFC" strokeWidth="2" strokeLinecap="round" fill="none" />
            {/* Garland arcs */}
            <path d="M27 56 Q43 65 59 56" stroke="#FDE047" strokeWidth="1.2" strokeDasharray="3 3" opacity="0.85" />
            <path d="M19 80 Q43 91 67 80" stroke="#FDE047" strokeWidth="1.2" strokeDasharray="3 3" opacity="0.85" />
            {/* Ornaments / Twinkling lights */}
            <circle cx="36" cy="36" r="2.3" fill={treeSparkle ? '#FDE047' : '#EF4444'} className="animate-pulse" />
            <circle cx="50" cy="40" r="2.3" fill={treeSparkle ? '#38BDF8' : '#FACC15'} />
            <circle cx="30" cy="60" r="2.6" fill={treeSparkle ? '#F43F5E' : '#38BDF8'} className="animate-pulse" />
            <circle cx="44" cy="56" r="2.5" fill="#FACC15" />
            <circle cx="56" cy="62" r="2.6" fill={treeSparkle ? '#A855F7' : '#F43F5E'} />
            <circle cx="24" cy="84" r="2.8" fill="#38BDF8" className="animate-pulse" />
            <circle cx="39" cy="82" r="2.8" fill="#EF4444" />
            <circle cx="52" cy="85" r="2.8" fill="#FACC15" className="animate-pulse" />
            <circle cx="64" cy="83" r="2.6" fill="#38BDF8" />
            {/* Glowing Top Star */}
            <path
              d="M43 4 L45.6 10.6 L52.6 11 L47 15.5 L48.9 22.4 L43 18.4 L37.1 22.4 L39 15.5 L33.4 11 L40.4 10.6 Z"
              fill="#FACC15"
              stroke="#FEF08A"
              strokeWidth="0.8"
            />
          </svg>
        </button>
      </div>

      {/* Moving Snowplow Truck («снегоуборщик едет и убирает снег») */}
      <button
        ref={plowElRef}
        type="button"
        onClick={() => dispatchSweepRef.current?.()}
        title="Снегоуборщик — расчищает сугробы"
        style={{
          position: 'fixed',
          left: 0,
          bottom: '2px',
          width: '112px',
          height: '58px',
          transform: 'translate3d(-140px, 0, 0)',
          willChange: 'transform, opacity',
        }}
        className="pointer-events-auto cursor-pointer focus:outline-none"
      >
        <svg width="112" height="58" viewBox="0 0 112 58" fill="none">
          {/* Headlight beam */}
          <polygon points="84,33 112,24 112,48 84,42" fill="rgba(254, 240, 138, 0.28)" />
          {/* Rear salt/snow hopper */}
          <rect x="8" y="23" width="38" height="20" rx="3" fill="#EA580C" stroke="#9A3412" strokeWidth="1" />
          <path d="M12 23 Q27 17 44 23 Z" fill="#F8FAFC" />
          {/* Hazard stripes */}
          <rect x="10" y="38" width="34" height="4" fill="#FACC15" />
          {/* Truck Cabin */}
          <path d="M48 16 H70 L78 27 V44 H48 Z" fill="#F97316" stroke="#9A3412" strokeWidth="1" />
          {/* Cabin snow cap */}
          <path d="M48 16 Q59 12 71 16 Z" fill="#FFFFFF" />
          {/* Windshield */}
          <path d="M54 19 H68 L74 28 H54 Z" fill="#BAE6FD" stroke="#0369A1" strokeWidth="1" />
          {/* Beacon light */}
          <rect x="56" y="10" width="6" height="5" rx="2" fill="#FACC15" className="animate-pulse" />
          {/* Chassis */}
          <rect x="10" y="42" width="70" height="5" rx="2" fill="#1E293B" />
          {/* Wheels */}
          <circle cx="24" cy="48" r="7.5" fill="#0F172A" stroke="#475569" strokeWidth="1.5" />
          <circle cx="24" cy="48" r="3" fill="#94A3B8" />
          <circle cx="64" cy="48" r="7.5" fill="#0F172A" stroke="#475569" strokeWidth="1.5" />
          <circle cx="64" cy="48" r="3" fill="#94A3B8" />
          {/* Hydraulic arm */}
          <path d="M77 38 L92 42" stroke="#475569" strokeWidth="3.5" strokeLinecap="round" />
          {/* Curved Snow Blade */}
          <path
            d="M89 28 Q99 39 88 53 L95 54 Q106 39 95 27 Z"
            fill="#FACC15"
            stroke="#CA8A04"
            strokeWidth="1.2"
          />
          <rect x="88" y="51" width="9" height="3" rx="1" fill="#334155" />
        </svg>
      </button>
    </div>
  );
}
