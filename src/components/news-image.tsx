"use client";

import { useEffect, useRef, useState } from "react";

import { BrandLogo } from "@/components/broadcast/brand-logo";
import { cn } from "@/lib/utils";

type NewsImageProps = {
  src: string | null;
  alt: string;
  className?: string;
  // The first picture of a page (the lead story of /tendencias): not lazy.
  eager?: boolean;
};

// News thumbnails come from arbitrary third-party CDNs (espncdn, …). We use a
// native <img> — like the event posters — to avoid allowlisting every hostname
// in next.config, and fall back to our own logo in grey (n-24, the owner's
// option A, 13-dic; .news-nophoto in globals.css) when there is no image or the
// CDN blocks hotlinking. It is inline: nothing else is requested.
export function NewsImage({ src, alt, className, eager = false }: NewsImageProps) {
  const [failed, setFailed] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);
  const showImage = Boolean(src) && !failed;

  // The <img> is server-rendered with the real src, so the browser can fire its
  // 'error' event before React attaches onError (common with CDNs that block
  // hotlinking). Re-check on mount: a broken image is complete with naturalWidth 0.
  useEffect(() => {
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth === 0) {
      setFailed(true);
    }
  }, [src]);

  return (
    <div
      className={cn(
        "relative flex items-center justify-center overflow-hidden bg-muted",
        className,
      )}
    >
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          ref={imgRef}
          src={src ?? undefined}
          alt={alt}
          loading={eager ? "eager" : "lazy"}
          // Some news CDNs (e.g. sherdog) block hotlinking by Referer; dropping
          // the referrer lets those images load instead of 403-ing to the logo.
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover"
          onError={() => setFailed(true)}
        />
      ) : (
        <span aria-hidden className="news-nophoto">
          <BrandLogo className="news-nophoto__logo" />
        </span>
      )}
    </div>
  );
}
