'use client';

import { useEffect, useRef, useState } from 'react';
import { Download, X, RefreshCw } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export default function PwaRegistration() {
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [showHelp, setShowHelp] = useState(false);
  const [standalone, setStandalone] = useState(false);
  const [isApple, setIsApple] = useState(false);
  const [updateReady, setUpdateReady] = useState(false);
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const waitingWorkerRef = useRef<ServiceWorker | null>(null);
  const reloadingRef = useRef(false);

  useEffect(() => {
    const onUpdateFound = () => {
      const worker = registrationRef.current?.installing;
      if (!worker) return;
      worker.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) {
          waitingWorkerRef.current = worker;
          setUpdateReady(true);
        }
      });
    };

    let swRegistration: ServiceWorkerRegistration | null = null;
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').then((registration) => {
        swRegistration = registration;
        registrationRef.current = registration;
        if (registration.waiting && navigator.serviceWorker.controller) {
          waitingWorkerRef.current = registration.waiting;
          setUpdateReady(true);
        }
        registration.addEventListener('updatefound', onUpdateFound);
      }).catch(() => {});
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
    const onVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return;
      const registration = registrationRef.current;
      if (registration) registration.update().catch(() => {});
    };
    const onControllerChange = () => {
      if (!reloadingRef.current) return;
      reloadingRef.current = false;
      window.location.reload();
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onAppInstalled);
    document.addEventListener('visibilitychange', onVisibilityChange);
    navigator.serviceWorker?.addEventListener('controllerchange', onControllerChange);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onAppInstalled);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      navigator.serviceWorker?.removeEventListener('controllerchange', onControllerChange);
      swRegistration?.removeEventListener('updatefound', onUpdateFound);
    };
  }, []);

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

  const handleReloadUpdate = () => {
    reloadingRef.current = true;
    const worker = waitingWorkerRef.current;
    if (worker) worker.postMessage({ type: 'SKIP_WAITING' });
    else window.location.reload();
  };

  return (
    <>
      {updateReady && (
        <div className="fixed bottom-4 left-4 z-[70] flex items-center gap-3 rounded-full border border-emerald-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-xl print:hidden">
          <span>New version available</span>
          <button
            type="button"
            onClick={handleReloadUpdate}
            className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-400"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Reload
          </button>
        </div>
      )}
      {!standalone && (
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
      )}
    </>
  );
}
