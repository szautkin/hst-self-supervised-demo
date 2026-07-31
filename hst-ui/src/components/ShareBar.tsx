import { useCallback, useEffect, useState } from "react";
import { Check, Link2, Linkedin, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  linkedInShareUrl,
  shareText,
  SITE_URL,
  twitterShareUrl,
} from "@/brand";

function XIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" fill="currentColor">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.744l7.727-8.835L1.254 2.25H8.08l4.259 5.687L18.244 2.25zm-1.161 17.52h1.833L7.084 4.126H5.117L17.083 19.77z" />
    </svg>
  );
}

export function ShareBar() {
  const [copied, setCopied] = useState(false);
  const [canNativeShare, setCanNativeShare] = useState(false);

  useEffect(() => {
    setCanNativeShare(typeof navigator !== "undefined" && typeof navigator.share === "function");
  }, []);

  const copyLink = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(SITE_URL);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      /* ignore */
    }
  }, []);

  const nativeShare = useCallback(async () => {
    if (!navigator.share) return;
    try {
      await navigator.share({ title: shareText, text: shareText, url: SITE_URL });
    } catch {
      /* user cancelled */
    }
  }, []);

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {canNativeShare ? (
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-10"
          onClick={() => void nativeShare()}
          aria-label="Share"
          title="Share"
        >
          <Share2 className="size-4" />
        </Button>
      ) : null}
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="size-10"
        onClick={() => void copyLink()}
        aria-label={copied ? "Link copied" : "Copy link"}
        title={copied ? "Copied" : "Copy link"}
      >
        {copied ? <Check className="size-4" /> : <Link2 className="size-4" />}
      </Button>
      <Button type="button" variant="outline" size="icon" className="size-10" asChild>
        <a href={twitterShareUrl()} target="_blank" rel="noopener noreferrer" aria-label="Share on X">
          <XIcon className="size-4" />
        </a>
      </Button>
      <Button type="button" variant="outline" size="icon" className="size-10" asChild>
        <a
          href={linkedInShareUrl()}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Share on LinkedIn"
        >
          <Linkedin className="size-4" />
        </a>
      </Button>
    </div>
  );
}
