import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Download, ExternalLink } from 'lucide-react';

interface QrCodePreviewProps {
  restaurantName: string;
  tableNumber: string;
  tableLabel: string;
  targetUrl: string;
  onOpenMenu?: () => void;
  compact?: boolean;
}

export const QrCodePreview: React.FC<QrCodePreviewProps> = ({
  restaurantName,
  tableNumber,
  tableLabel,
  targetUrl,
  onOpenMenu,
  compact = false,
}) => {
  const [dataUrl, setDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(targetUrl, {
      width: 440,
      margin: 2,
      color: {
        dark: '#18181B',
        light: '#FFFFFF',
      },
      errorCorrectionLevel: 'M',
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [targetUrl]);

  const handleDownload = async () => {
    if (!dataUrl) return;
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 820;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.strokeStyle = '#E4E4E7';
    ctx.lineWidth = 4;
    ctx.strokeRect(20, 20, canvas.width - 40, canvas.height - 40);

    ctx.fillStyle = '#FACC15';
    ctx.fillRect(20, 20, canvas.width - 40, 14);

    ctx.fillStyle = '#18181B';
    ctx.font = 'bold 34px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(restaurantName.slice(0, 28), canvas.width / 2, 100);

    ctx.fillStyle = '#475569';
    ctx.font = '600 24px sans-serif';
    ctx.fillText(`Table ${tableNumber} · ${tableLabel}`.slice(0, 36), canvas.width / 2, 145);

    const img = new Image();
    img.onload = () => {
      ctx.drawImage(img, 120, 185, 400, 400);
      ctx.fillStyle = '#0F172A';
      ctx.font = 'bold 26px sans-serif';
      ctx.fillText('Scan to Order', canvas.width / 2, 650);
      ctx.fillStyle = '#64748B';
      ctx.font = '20px sans-serif';
      ctx.fillText('No app download needed · Powered by Ordzo', canvas.width / 2, 695);

      const link = document.createElement('a');
      link.download = `table-${tableNumber}-qr.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
    };
    img.src = dataUrl;
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(targetUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="flex flex-col items-center">
      <div
        className={`bg-white border border-slate-200 rounded-xl flex items-center justify-center ${
          compact ? 'p-2.5 w-32 h-32' : 'p-4 w-48 h-48'
        }`}
      >
        {dataUrl ? (
          <img
            src={dataUrl}
            alt={`QR code for Table ${tableNumber}`}
            className="w-full h-full object-contain"
          />
        ) : (
          <div className="w-full h-full bg-slate-100 rounded animate-pulse" />
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          onClick={handleDownload}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-200 bg-white text-xs font-medium text-[#18181B] hover:bg-zinc-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 text-[#B45309]" />
          Download PNG
        </button>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-200 bg-white text-xs font-medium text-zinc-700 hover:bg-zinc-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-[#B45309]" />
              Copied
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5 text-zinc-500" />
              Copy Link
            </>
          )}
        </button>
        {onOpenMenu && (
          <button
            type="button"
            onClick={onOpenMenu}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FACC15] text-xs font-semibold text-[#18181B] hover:bg-[#EAB308] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Test Scan
          </button>
        )}
      </div>
    </div>
  );
};
