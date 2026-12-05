'use client';

import { useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export default function PwaRegistration() {
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [showHelp, setShowHelp] = useState(false);
  const [standalone, setStandalone] = useState(false);
  const [isApple, setIsApple] = useState(false);

  useEffect(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }

    const nav = window.navigator as Navigator & { standalone?: boolean };
    setStandalone(window.matchMedia('(display-mode: standalone)').matches || nav.standalone === true);
    setIsApple(/iPad|iPhone|iPod/.test(nav.userAgent) || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1));

    const onBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallEvent(event as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setInstallEvent(null);
      setStandalone(true);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  if (standalone) return null;

  const handleInstall = async () => {
    if (!installEvent) {
      setShowHelp((value) => !value);
      return;
    }

    const event = installEvent;
    setInstallEvent(null);
    setShowHelp(false);
    await event.prompt();
    await event.userChoice;
  };

  return (
    <div className="fixed bottom-4 right-4 z-[60] flex flex-col items-end gap-2 print:hidden">
      {showHelp && (
        <div className="w-72 rounded-xl border border-emerald-100 bg-white p-4 text-sm text-slate-600 shadow-xl">
          <div className="mb-2 flex items-center justify-between">
            <span className="font-bold text-slate-800">How to install</span>
            <button
              type="button"
              onClick={() => setShowHelp(false)}
              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              aria-label="Close install instructions"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          {isApple ? (
            <p>Tap the Share button, then choose &ldquo;Add to Home Screen&rdquo;.</p>
          ) : (
            <p>Open your browser menu and choose &ldquo;Install app&rdquo; (or &ldquo;Add to Home Screen&rdquo;).</p>
          )}
        </div>
      )}
      <button
        type="button"
        onClick={handleInstall}
        className="flex items-center gap-2 rounded-full bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white shadow-lg shadow-emerald-900/20 transition-colors hover:bg-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-400"
      >
        <Download className="h-4 w-4" />
        Install app
      </button>
    </div>
  );
}
