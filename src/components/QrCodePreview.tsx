import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Download, ExternalLink, UtensilsCrossed } from 'lucide-react';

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
      width: 480,
      margin: 2,
      color: {
        dark: '#1C1917',
        light: '#FFFFFF',
      },
      errorCorrectionLevel: 'H',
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
    canvas.width = 680;
    canvas.height = 880;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Warm cream background
    ctx.fillStyle = '#FFFDF8';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle outer border & inner culinary frame
    ctx.strokeStyle = '#E7D9B9';
    ctx.lineWidth = 4;
    ctx.strokeRect(22, 22, canvas.width - 44, canvas.height - 44);

    // Top saffron & espresso restaurant header ribbon
    ctx.fillStyle = '#1C1917';
    ctx.fillRect(22, 22, canvas.width - 44, 152);
    ctx.fillStyle = '#FACC15';
    ctx.fillRect(22, 166, canvas.width - 44, 8);

    // Small golden culinary cloche emblem on header
    ctx.strokeStyle = '#FACC15';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(canvas.width / 2, 64, 18, Math.PI, 0);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(canvas.width / 2 - 24, 65);
    ctx.lineTo(canvas.width / 2 + 24, 65);
    ctx.stroke();
    ctx.fillStyle = '#FACC15';
    ctx.beginPath();
    ctx.arc(canvas.width / 2, 43, 3.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FFFDF8';
    ctx.font = 'bold 34px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(restaurantName.slice(0, 28), canvas.width / 2, 114);

    ctx.fillStyle = '#FDE68A';
    ctx.font = '600 18px sans-serif';
    ctx.fillText('FRESHLY PREPARED FOR YOUR TABLE', canvas.width / 2, 146);

    // Table badge pill
    const badgeW = 240;
    const badgeH = 42;
    const badgeX = (canvas.width - badgeW) / 2;
    ctx.fillStyle = '#FEF3C7';
    ctx.fillRect(badgeX, 200, badgeW, badgeH);
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 2;
    ctx.strokeRect(badgeX, 200, badgeW, badgeH);

    ctx.fillStyle = '#92400E';
    ctx.font = 'bold 21px sans-serif';
    ctx.fillText(`TABLE ${tableNumber} · ${tableLabel}`.slice(0, 22), canvas.width / 2, 228);

    // White QR plate container with warm golden corner accents
    const qrBoxSize = 404;
    const qrBoxX = (canvas.width - qrBoxSize) / 2;
    const qrBoxY = 264;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(qrBoxX, qrBoxY, qrBoxSize, qrBoxSize);
    ctx.strokeStyle = '#E7D9B9';
    ctx.lineWidth = 3;
    ctx.strokeRect(qrBoxX, qrBoxY, qrBoxSize, qrBoxSize);

    // Corner brackets
    const cLen = 28;
    ctx.strokeStyle = '#D97706';
    ctx.lineWidth = 5;
    // Top-left
    ctx.beginPath();
    ctx.moveTo(qrBoxX, qrBoxY + cLen);
    ctx.lineTo(qrBoxX, qrBoxY);
    ctx.lineTo(qrBoxX + cLen, qrBoxY);
    ctx.stroke();
    // Top-right
    ctx.beginPath();
    ctx.moveTo(qrBoxX + qrBoxSize - cLen, qrBoxY);
    ctx.lineTo(qrBoxX + qrBoxSize, qrBoxY);
    ctx.lineTo(qrBoxX + qrBoxSize, qrBoxY + cLen);
    ctx.stroke();
    // Bottom-left
    ctx.beginPath();
    ctx.moveTo(qrBoxX, qrBoxY + qrBoxSize - cLen);
    ctx.lineTo(qrBoxX, qrBoxY + qrBoxSize);
    ctx.lineTo(qrBoxX + cLen, qrBoxY + qrBoxSize);
    ctx.stroke();
    // Bottom-right
    ctx.beginPath();
    ctx.moveTo(qrBoxX + qrBoxSize - cLen, qrBoxY + qrBoxSize);
    ctx.lineTo(qrBoxX + qrBoxSize, qrBoxY + qrBoxSize);
    ctx.lineTo(qrBoxX + qrBoxSize, qrBoxY + qrBoxSize - cLen);
    ctx.stroke();

    const img = new Image();
    img.onload = () => {
      ctx.drawImage(img, qrBoxX + 18, qrBoxY + 18, qrBoxSize - 36, qrBoxSize - 36);

      ctx.fillStyle = '#1C1917';
      ctx.font = 'bold 28px sans-serif';
      ctx.fillText('SCAN MENU · ORDER & ENJOY', canvas.width / 2, 728);

      ctx.fillStyle = '#57534E';
      ctx.font = '19px sans-serif';
      ctx.fillText('Point phone camera · Customize spice & notes · No app needed', canvas.width / 2, 766);

      ctx.fillStyle = '#B45309';
      ctx.font = 'bold 18px sans-serif';
      ctx.fillText('Powered by Ordzo', canvas.width / 2, 816);

      const link = document.createElement('a');
      link.download = `table-${tableNumber}-ordzo-standee.png`;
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
      {compact ? (
        <div className="bg-[#FFFDF8] border-2 border-[#E7D9B9] rounded-2xl p-2.5 w-36 flex flex-col items-center shadow-xs">
          <div className="w-full bg-[#1C1917] text-[#FACC15] rounded-lg px-2 py-1 flex items-center justify-center gap-1 mb-2">
            <UtensilsCrossed className="w-2.5 h-2.5 shrink-0" />
            <span className="font-mono text-[9px] font-bold uppercase tracking-wider truncate">
              Table {tableNumber}
            </span>
          </div>
          <div className="bg-white rounded-xl p-1.5 w-28 h-28 flex items-center justify-center border border-amber-100">
            {dataUrl ? (
              <img
                src={dataUrl}
                alt={`QR code for Table ${tableNumber}`}
                className="w-full h-full object-contain"
              />
            ) : (
              <div className="w-full h-full bg-stone-100 rounded animate-pulse" />
            )}
          </div>
          <span className="mt-1.5 text-[9px] font-semibold tracking-wide text-[#92400E] uppercase">
            Scan Menu
          </span>
        </div>
      ) : (
        <div className="bg-[#FFFDF8] border-2 border-[#E7D9B9] rounded-2xl overflow-hidden w-56 shadow-xs">
          <div className="bg-[#1C1917] px-3 py-2.5 text-center border-b-4 border-[#FACC15]">
            <div className="inline-flex items-center gap-1.5 text-[#FACC15] text-[10px] font-bold uppercase tracking-wider">
              <UtensilsCrossed className="w-3 h-3" />
              <span>Table {tableNumber}</span>
            </div>
            <div className="text-xs font-display font-bold text-[#FFFDF8] truncate mt-0.5">
              {restaurantName}
            </div>
          </div>
          <div className="p-3.5 flex flex-col items-center">
            <div className="bg-white border-2 border-amber-200 rounded-xl p-2 w-40 h-40 flex items-center justify-center">
              {dataUrl ? (
                <img
                  src={dataUrl}
                  alt={`QR code for Table ${tableNumber}`}
                  className="w-full h-full object-contain"
                />
              ) : (
                <div className="w-full h-full bg-stone-100 rounded animate-pulse" />
              )}
            </div>
            <div className="mt-2.5 text-[11px] font-bold text-[#1C1917] tracking-wide uppercase">
              Scan Menu · Order &amp; Pay
            </div>
            <div className="text-[10px] text-[#B45309] font-medium">
              {tableLabel || 'Dine-In Table'}
            </div>
          </div>
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          onClick={handleDownload}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E2DCD0] bg-white text-xs font-medium text-[#1C1917] hover:bg-[#F4F1EA] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 text-[#B45309]" />
          Download PNG
        </button>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E2DCD0] bg-white text-xs font-medium text-stone-700 hover:bg-[#F4F1EA] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-[#B45309]" />
              Copied
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5 text-stone-500" />
              Copy Link
            </>
          )}
        </button>
        {onOpenMenu && (
          <button
            type="button"
            onClick={onOpenMenu}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FACC15] text-xs font-semibold text-[#1C1917] hover:bg-[#EAB308] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Test Scan
          </button>
        )}
      </div>
    </div>
  );
};

