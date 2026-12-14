import { useEffect, useRef } from "react";
import { onAssets } from "@/studio/images";
import { renderDocument } from "@/studio/render";
import { useStudio } from "@/studio/store";
import type { DesignDoc } from "@/studio/types";

export function DocPreview({ doc, className = "h-48" }: { doc: DesignDoc; className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fontsReady = useStudio((state) => state.fontsReady);
  const landscape = doc.width > doc.height;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const draw = () => {
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (width < 2 || height < 2) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const scale = (width * dpr) / doc.width;
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      renderDocument(ctx, doc);
    };
    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    const stop = onAssets(draw);
    void document.fonts?.ready.then(draw);
    draw();
    return () => {
      observer.disconnect();
      stop();
    };
  }, [doc, fontsReady]);

  return (
    <div className={`flex items-center justify-center bg-stage ${className}`}>
      <div
        className="max-h-[86%] max-w-[86%]"
        style={{
          aspectRatio: `${doc.width} / ${doc.height}`,
          height: landscape ? "auto" : "86%",
          width: landscape ? "86%" : "auto",
        }}
      >
        <canvas ref={canvasRef} className="h-full w-full" />
      </div>
    </div>
  );
}
