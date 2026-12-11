"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { Eraser } from "lucide-react";
import { Button } from "@/components/ui/button";

export type SignaturePadHandle = { toBlob: () => Promise<Blob | null>; isEmpty: () => boolean; clear: () => void };

/**
 * Assinatura com o dedo (ou caneta/mouse) num canvas, via Pointer Events.
 * O canvas acompanha a densidade de pixels da tela para o traço não sair serrilhado no PDF,
 * e `touch-action: none` impede que o gesto role a página enquanto o recebedor assina.
 */
export const SignaturePad = forwardRef<SignaturePadHandle, { clearLabel: string; placeholder: string; onChange?: (empty: boolean) => void }>(
  function SignaturePad({ clearLabel, placeholder, onChange }, ref) {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const drawing = useRef(false);
    const last = useRef<{ x: number; y: number } | null>(null);
    const [empty, setEmpty] = useState(true);

    const setupCanvas = () => {
      const c = canvasRef.current;
      if (!c) return;
      const ratio = Math.max(window.devicePixelRatio || 1, 2);
      const { width, height } = c.getBoundingClientRect();
      c.width = Math.round(width * ratio);
      c.height = Math.round(height * ratio);
      const ctx = c.getContext("2d")!;
      ctx.scale(ratio, ratio);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = "#0b1a3a";
    };

    useEffect(() => {
      setupCanvas();
      // Girar o celular redimensiona o canvas e apaga o traço: limpa o estado junto
      const onResize = () => {
        setupCanvas();
        setEmpty(true);
        onChange?.(true);
      };
      window.addEventListener("orientationchange", onResize);
      return () => window.removeEventListener("orientationchange", onResize);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const point = (e: React.PointerEvent<HTMLCanvasElement>) => {
      const r = e.currentTarget.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };

    const down = (e: React.PointerEvent<HTMLCanvasElement>) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      drawing.current = true;
      last.current = point(e);
      const ctx = e.currentTarget.getContext("2d")!;
      ctx.beginPath();
      ctx.arc(last.current.x, last.current.y, 1.2, 0, Math.PI * 2);
      ctx.fillStyle = "#0b1a3a";
      ctx.fill();
    };
    const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (!drawing.current || !last.current) return;
      const ctx = e.currentTarget.getContext("2d")!;
      const p = point(e);
      ctx.beginPath();
      ctx.moveTo(last.current.x, last.current.y);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      last.current = p;
      if (empty) {
        setEmpty(false);
        onChange?.(false);
      }
    };
    const up = () => {
      drawing.current = false;
      last.current = null;
    };

    const clear = () => {
      const c = canvasRef.current;
      if (!c) return;
      c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
      setEmpty(true);
      onChange?.(true);
    };

    useImperativeHandle(ref, () => ({
      isEmpty: () => empty,
      clear,
      // Fundo branco: PNG transparente fica preto em alguns leitores de PDF
      toBlob: () =>
        new Promise((resolve) => {
          const c = canvasRef.current;
          if (!c) return resolve(null);
          const out = document.createElement("canvas");
          out.width = c.width;
          out.height = c.height;
          const ctx = out.getContext("2d")!;
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, out.width, out.height);
          ctx.drawImage(c, 0, 0);
          out.toBlob(resolve, "image/png");
        }),
    }));

    return (
      <div className="grid gap-1">
        <div className="relative overflow-hidden rounded-xl border-2 border-dashed bg-white">
          <canvas
            ref={canvasRef}
            className="block h-48 w-full touch-none"
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={up}
            onPointerLeave={up}
          />
          {empty && <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-slate-400">{placeholder}</span>}
          <span className="pointer-events-none absolute right-4 bottom-10 left-4 border-b border-slate-300" />
        </div>
        <Button type="button" variant="ghost" size="sm" className="justify-self-end" onClick={clear} disabled={empty}>
          <Eraser /> {clearLabel}
        </Button>
      </div>
    );
  },
);
