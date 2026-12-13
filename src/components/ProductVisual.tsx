import { useState } from 'react';
import { Laptop, Smartphone, Headphones, Watch, Monitor, Keyboard, Tablet, Wind } from 'lucide-react';
import type { Product } from '../types/shopsmart.ts';

interface ProductVisualProps {
  product: Product;
  className?: string;
}

function CustomHardwareIllustration({ product }: { product: Product }) {
  const type = product.illustrationType;
  if (type === 'keyboard') {
    return (
      <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#F4F3EF] to-[#E6E3DC] p-6">
        <svg viewBox="0 0 280 180" className="w-4/5 h-4/5 drop-shadow-sm" aria-label={product.name}>
          <rect x="20" y="38" width="240" height="104" rx="10" fill="#1E293B" />
          <rect x="26" y="44" width="228" height="92" rx="7" fill="#334155" />
          {[0, 1, 2, 3].map((row) =>
            Array.from({ length: 12 }).map((_, col) => {
              const isSpace = row === 3 && col >= 3 && col <= 8;
              if (row === 3 && col > 3 && col <= 8) return null;
              const width = isSpace ? 96 : 14;
              const x = 34 + col * 18;
              const y = 54 + row * 20;
              const fill =
                (row === 0 && col === 0) || (row === 2 && col === 11)
                  ? '#2563EB'
                  : '#E2E8F0';
              return (
                <rect
                  key={`${row}-${col}`}
                  x={x}
                  y={y}
                  width={width}
                  height={14}
                  rx="2.5"
                  fill={fill}
                />
              );
            }),
          )}
          <circle cx="240" cy="60" r="7" fill="#94A3B8" />
        </svg>
      </div>
    );
  }

  if (type === 'tablet') {
    return (
      <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#F4F3EF] to-[#E6E3DC] p-6">
        <svg viewBox="0 0 280 200" className="w-4/5 h-4/5 drop-shadow-sm" aria-label={product.name}>
          <rect x="52" y="20" width="176" height="148" rx="12" fill="#0F172A" />
          <rect x="58" y="26" width="164" height="136" rx="8" fill="#1E293B" />
          <defs>
            <linearGradient id="oledGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#1D4ED8" />
              <stop offset="55%" stopColor="#0F172A" />
              <stop offset="100%" stopColor="#334155" />
            </linearGradient>
          </defs>
          <rect x="62" y="30" width="156" height="128" rx="6" fill="url(#oledGrad)" />
          <rect x="44" y="176" width="192" height="7" rx="3.5" fill="#CBD5E1" />
        </svg>
      </div>
    );
  }

  if (type === 'purifier') {
    return (
      <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#F4F3EF] to-[#E6E3DC] p-6">
        <svg viewBox="0 0 240 200" className="w-4/5 h-4/5 drop-shadow-sm" aria-label={product.name}>
          <rect x="108" y="24" width="24" height="128" rx="6" fill="#64748B" />
          <rect x="92" y="18" width="56" height="36" rx="10" fill="#1E293B" />
          <circle cx="120" cy="36" r="10" fill="#2563EB" />
          <rect x="74" y="148" width="92" height="22" rx="6" fill="#0F172A" />
          <rect x="82" y="166" width="76" height="4" rx="2" fill="#16A34A" />
        </svg>
      </div>
    );
  }

  const Icon =
    product.category === 'Laptops'
      ? Laptop
      : product.category === 'Smartphones'
        ? Smartphone
        : product.category === 'Audio'
          ? Headphones
          : product.category === 'Wearables'
            ? Watch
            : product.category === 'Monitors'
              ? Monitor
              : product.category === 'Accessories'
                ? product.name.toLowerCase().includes('ipad')
                  ? Tablet
                  : Keyboard
                : Wind;

  return (
    <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#F3F4F6] to-[#E5E7EB] p-6 text-slate-500">
      <Icon className="w-12 h-12 stroke-[1.5]" />
      <span className="text-xs font-medium text-slate-600 text-center line-clamp-1">
        {product.brand} {product.modelNumber}
      </span>
    </div>
  );
}

export function ProductVisual({ product, className = '' }: ProductVisualProps) {
  const [failed, setFailed] = useState(false);

  if (!product.imageUrl || failed) {
    return (
      <div className={`overflow-hidden bg-[#F3F2EE] ${className}`}>
        <CustomHardwareIllustration product={product} />
      </div>
    );
  }

  return (
    <div className={`overflow-hidden bg-[#F3F2EE] ${className}`}>
      <img
        src={product.imageUrl}
        alt={product.name}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="w-full h-full object-cover object-center transition-transform duration-300 group-hover:scale-[1.03]"
      />
    </div>
  );
}
