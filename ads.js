import { ADSENSE } from './config.js';

export function initAds() {
  const containers = [...document.querySelectorAll('.ad-slot')];
  if (!ADSENSE.client?.startsWith('ca-pub-')) {
    containers.forEach((el) => el.remove());
    return;
  }

  if (!document.querySelector('script[src*="adsbygoogle.js"]')) {
    const script = document.createElement('script');
    script.async = true;
    script.crossOrigin = 'anonymous';
    script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE.client}`;
    script.onerror = () => containers.forEach((el) => el.remove());
    document.head.append(script);
  }

  containers.forEach((container) => {
    const slot = container.dataset.slot;
    if (!ADSENSE.slots[slot]) {
      container.remove();
      return;
    }
    const ins = document.createElement('ins');
    ins.className = 'adsbygoogle';
    ins.style.display = 'block';
    ins.dataset.adClient = ADSENSE.client;
    ins.dataset.adSlot = ADSENSE.slots[slot];
    ins.dataset.adFormat = 'auto';
    ins.dataset.fullWidthResponsive = 'true';
    container.append(ins);
    try {
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch {
      container.remove();
    }
  });
}
