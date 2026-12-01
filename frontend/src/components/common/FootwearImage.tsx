import { useEffect, useState } from 'react';
import { Footprints } from 'lucide-react';

interface FootwearImageProps {
  src: string | null | undefined;
  alt: string;
  className?: string;
  compact?: boolean;
}

/**
 * Resilient footwear photo renderer enforcing Zero-Broken-Image fallback.
 * Displays a styled neutral placeholder with a footwear icon when no photo is
 * uploaded or when an asset fails to load.
 */
export function FootwearImage({
  src,
  alt,
  className = '',
  compact = false,
}: FootwearImageProps) {
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [src]);

  if (!src || hasError) {
    return (
      <div
        className={`w-full h-full bg-gradient-to-br from-slate-100 via-slate-50 to-slate-200/70 flex flex-col items-center justify-center text-slate-400 select-none ${className}`}
        role="img"
        aria-label={alt}
      >
        <Footprints
          className={compact ? 'w-5 h-5 text-slate-400' : 'w-9 h-9 text-slate-400'}
          aria-hidden="true"
        />
        {!compact && (
          <span className="mt-2 px-3 text-center text-xs font-medium text-slate-500 line-clamp-1">
            {alt}
          </span>
        )}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      loading="lazy"
      onError={() => setHasError(true)}
      className={`w-full h-full object-cover ${className}`}
    />
  );
}
