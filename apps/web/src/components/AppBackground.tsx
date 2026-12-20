import { useEffect, useRef, type PointerEvent, type ReactNode } from 'react';

const spacing = 26;
const influence = 165;
const maxShift = 29;
type Point = { x: number; y: number };

export function AppBackground({ children }: { children: ReactNode }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const updateDots = useRef<((point: Point | null) => void) | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    let pointer: Point | null = null;
    let frame = 0;
    let width = 0;
    let height = 0;

    function draw() {
      frame = 0;
      if (!context) return;
      context.clearRect(0, 0, width, height);
      const grid = new Path2D();
      const nearby = new Path2D();

      const cursor = pointer;
      for (let y = spacing / 2; y < height; y += spacing) {
        for (let x = spacing / 2; x < width; x += spacing) {
          let dotX = x;
          let dotY = y;
          let strength = 0;
          if (cursor) {
            const dx = x - cursor.x;
            const dy = y - cursor.y;
            const distance = Math.hypot(dx, dy);
            if (distance > 0 && distance < influence) {
              strength = 1 - distance / influence;
              const shift = maxShift * strength;
              dotX += dx / distance * shift;
              dotY += dy / distance * shift;
            }
          }
          const dots = strength > 0 ? nearby : grid;
          const radius = 1.15 + strength * 0.7;
          dots.moveTo(dotX + radius, dotY);
          dots.arc(dotX, dotY, radius, 0, Math.PI * 2);
        }
      }
      context.fillStyle = '#789888';
      context.fill(grid);
      context.fillStyle = '#638d76';
      context.fill(nearby);
    }

    function scheduleDraw() {
      if (!frame) frame = window.requestAnimationFrame(draw);
    }

    function resize() {
      if (!canvas || !context) return;
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      const scale = Math.min(window.devicePixelRatio, 2);
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      context.setTransform(scale, 0, 0, scale, 0, 0);
      scheduleDraw();
    }

    updateDots.current = (point) => {
      if (reducedMotion.matches || (point === null && pointer === null)) return;
      if (point && pointer && Math.abs(point.x - pointer.x) < 2 && Math.abs(point.y - pointer.y) < 2) return;
      pointer = point;
      scheduleDraw();
    };

    function resetPointer() {
      pointer = null;
      scheduleDraw();
    }

    resize();
    window.addEventListener('resize', resize);
    reducedMotion.addEventListener('change', resetPointer);
    return () => {
      updateDots.current = null;
      window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
      reducedMotion.removeEventListener('change', resetPointer);
    };
  }, []);

  function moveBackground(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType === 'touch' && event.type === 'pointermove') return;
    const { clientX: x, clientY: y } = event;
    event.currentTarget.style.setProperty('--glow-x', `${x}px`);
    event.currentTarget.style.setProperty('--glow-y', `${y}px`);
    updateDots.current?.({ x, y });
  }

  return (
    <div className="app-background" onPointerMove={moveBackground} onPointerDown={moveBackground}
      onPointerLeave={() => updateDots.current?.(null)}>
      <canvas ref={canvasRef} className="background-dots" aria-hidden="true" />
      <div className="app-content">{children}</div>
    </div>
  );
}
