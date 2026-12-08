import React, { useState } from 'react';
import { Utensils } from 'lucide-react';
import { sanitizeImageSrc } from '../lib/sanitizeUrl';

interface DishImageProps {
  src: string;
  alt: string;
  className?: string;
}

export const DishImage: React.FC<DishImageProps> = ({ src, alt, className = '' }) => {
  const [failed, setFailed] = useState(false);
  const safeSrc = sanitizeImageSrc(src);

  if (!safeSrc || failed) {
    return (
      <div
        className={`bg-gradient-to-br from-zinc-100 to-amber-50 flex flex-col items-center justify-center text-zinc-500 p-3 text-center ${className}`}
        role="img"
        aria-label={alt}
      >
        <Utensils className="w-6 h-6 text-[#B45309] mb-1" />
        <span className="text-xs font-medium text-zinc-600 line-clamp-2">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={safeSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};
