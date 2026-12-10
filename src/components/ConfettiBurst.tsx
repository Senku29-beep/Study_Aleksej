import { useEffect, useState } from 'react';

interface ConfettiBurstProps {
  triggerKey: number;
}

interface Piece {
  id: number;
  left: number;
  color: string;
  size: number;
  delay: number;
  duration: number;
  round: boolean;
}

const COLORS = ['#10b981', '#4f46e5', '#f59e0b', '#e11d48', '#7c3aed', '#0ea5e9'];

export function ConfettiBurst({ triggerKey }: ConfettiBurstProps) {
  const [pieces, setPieces] = useState<Piece[]>([]);

  useEffect(() => {
    if (triggerKey <= 0) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const generated: Piece[] = Array.from({ length: 64 }, (_, i) => ({
      id: i,
      left: Math.random() * 100,
      color: COLORS[i % COLORS.length],
      size: 6 + Math.random() * 6,
      delay: Math.random() * 0.45,
      duration: 2 + Math.random() * 1.4,
      round: i % 2 === 0,
    }));
    setPieces(generated);
    const timer = window.setTimeout(() => setPieces([]), 3800);
    return () => window.clearTimeout(timer);
  }, [triggerKey]);

  if (!pieces.length) return null;

  return (
    <div className="pointer-events-none fixed inset-0 z-50 overflow-hidden" aria-hidden="true">
      <style>{`
        @keyframes studyConfettiFall {
          0% { opacity: 1; transform: translateY(-10vh) rotate(0deg); }
          100% { opacity: 0; transform: translateY(105vh) rotate(720deg); }
        }
      `}</style>
      {pieces.map((p) => (
        <span
          key={p.id}
          style={{
            position: 'absolute',
            top: 0,
            left: `${p.left}%`,
            width: p.size,
            height: p.size,
            backgroundColor: p.color,
            borderRadius: p.round ? '9999px' : '2px',
            animation: `studyConfettiFall ${p.duration}s ease-in ${p.delay}s forwards`,
          }}
        />
      ))}
    </div>
  );
}
