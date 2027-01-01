import React, { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  Monitor,
  Smartphone,
  WifiOff,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'panel';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'header' }) => {
  const { isInstallable, isInstalled, isIOS, isAndroid, isInIframe, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copied, setCopied] = useState(false);

  if (isInstalled) {
    if (variant === 'panel') {
      return (
        <div className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 whitespace-nowrap shrink-0">
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
          <span>Installed as App · Offline Ready</span>
        </div>
      );
    }
    return null;
  }

  const handleInstallClick = async () => {
    if (isInstallable) {
      const outcome = await install();
      if (outcome === 'unavailable') {
        setShowGuide(true);
      }
      return;
    }
    setShowGuide(true);
  };

  const handleCopyLink = async () => {
    const url = typeof window !== 'undefined' ? window.location.origin : '';
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = url;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand('copy');
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2500);
      } finally {
        document.body.removeChild(textarea);
      }
    }
  };

  const appUrl = typeof window !== 'undefined' ? window.location.origin : '';

  return (
    <>
      <button
        type="button"
        onClick={handleInstallClick}
        className={
          variant === 'header'
            ? 'inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer'
            : 'inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer'
        }
      >
        <Download className="h-3.5 w-3.5" />
        <span className={variant === 'header' ? 'hidden sm:inline' : ''}>
          {variant === 'header'
            ? 'Install App'
            : isInstallable
              ? 'Install App Now'
              : 'Download / Install App'}
        </span>
        {variant === 'header' && <span className="sm:hidden">Install</span>}
      </button>

      {showGuide && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-guide-title"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src="/pwa-192x192.png"
                  alt="Press & Pixel Cebu app icon"
                  className="h-11 w-11 rounded-xl border border-slate-200 object-cover shadow-2xs"
                />
                <div>
                  <h3 id="pwa-install-guide-title" className="text-base font-bold text-slate-900">
                    Install Press &amp; Pixel Cebu
                  </h3>
                  <p className="text-xs text-slate-500">
                    Standalone app for phone, tablet &amp; desktop
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close installation guide"
                onClick={() => setShowGuide(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isInIframe && (
              <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">
                <p className="font-semibold">Open in your browser to install</p>
                <p className="mt-0.5 text-amber-800">
                  Embedded previews block app installation. Copy the app link below, open it directly in Chrome, Edge, or Safari, then tap <strong>Install App</strong>.
                </p>
              </div>
            )}

            <div className="mt-4 space-y-2.5 text-xs text-slate-700">
              {isIOS ? (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <div className="flex items-center gap-1.5 font-bold text-slate-900">
                    <Smartphone className="h-3.5 w-3.5 text-blue-700" />
                    <span>iPhone / iPad (Safari)</span>
                  </div>
                  <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-slate-600">
                    <li>Tap the <strong>Share</strong> icon in Safari&apos;s toolbar.</li>
                    <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
                    <li>Tap <strong>Add</strong> — launch anytime from your Home Screen.</li>
                  </ol>
                </div>
              ) : isAndroid ? (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <div className="flex items-center gap-1.5 font-bold text-slate-900">
                    <Smartphone className="h-3.5 w-3.5 text-blue-700" />
                    <span>Android (Chrome / Edge)</span>
                  </div>
                  <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-slate-600">
                    <li>Tap the browser menu <strong>⋮</strong> (top right).</li>
                    <li>Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li>
                    <li>Confirm <strong>Install</strong> to place the icon on your phone.</li>
                  </ol>
                </div>
              ) : (
                <>
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                    <div className="flex items-center gap-1.5 font-bold text-slate-900">
                      <Monitor className="h-3.5 w-3.5 text-blue-700" />
                      <span>PC / Mac (Chrome or Edge)</span>
                    </div>
                    <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-slate-600">
                      <li>Click the <strong>Install</strong> icon inside the right side of the address bar.</li>
                      <li>Or open menu <strong>⋮</strong> → <strong>Cast, save, and share</strong> → <strong>Install Press &amp; Pixel Cebu</strong>.</li>
                    </ol>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                    <div className="flex items-center gap-1.5 font-bold text-slate-900">
                      <Smartphone className="h-3.5 w-3.5 text-blue-700" />
                      <span>Android &amp; iPhone / iPad</span>
                    </div>
                    <ul className="mt-1.5 list-disc space-y-1 pl-4 text-slate-600">
                      <li><strong>Android Chrome:</strong> Menu <strong>⋮</strong> → <strong>Install app</strong>.</li>
                      <li><strong>iPhone / iPad Safari:</strong> <strong>Share</strong> → <strong>Add to Home Screen</strong>.</li>
                    </ul>
                  </div>
                </>
              )}
            </div>

            <div className="mt-3 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-[11px] font-medium text-emerald-800">
              <WifiOff className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
              <span>Works offline with auto-save — quotes, inventory &amp; orders sync when back online.</span>
            </div>

            {appUrl && (
              <div className="mt-3 flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={appUrl}
                  aria-label="App URL"
                  className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 font-mono text-[11px] text-slate-700 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copy Link</span>
                    </>
                  )}
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-4 w-full rounded-lg bg-slate-900 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </>
  );
};
