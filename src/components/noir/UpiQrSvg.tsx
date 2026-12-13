"use client";

import { useMemo } from "react";
import QRCode from "qrcode";

interface UpiQrSvgProps {
  value: string;
  size?: number;
  label?: string;
  className?: string;
}

export function UpiQrSvg({
  value,
  size = 112,
  label = "UPI payment QR code",
  className = "",
}: UpiQrSvgProps) {
  const qrData = useMemo(() => {
    if (!value) return null;
    try {
      const qr = QRCode.create(value, { errorCorrectionLevel: "M" });
      const count = qr.modules.size;
      const bits = qr.modules.data;
      const parts: string[] = [];
      const pad = 2;
      for (let r = 0; r < count; r += 1) {
        for (let c = 0; c < count; c += 1) {
          if (bits[r * count + c]) {
            parts.push(`M${c + pad},${r + pad}h1v1h-1z`);
          }
        }
      }
      return { viewBoxSize: count + pad * 2, path: parts.join("") };
    } catch {
      return null;
    }
  }, [value]);

  if (!qrData) return null;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${qrData.viewBoxSize} ${qrData.viewBoxSize}`}
      width={size}
      height={size}
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
      className={`rounded border border-black/15 bg-white p-1 ${className}`}
    >
      <rect
        x={0}
        y={0}
        width={qrData.viewBoxSize}
        height={qrData.viewBoxSize}
        fill="#ffffff"
      />
      <path d={qrData.path} fill="#111111" />
    </svg>
  );
}
