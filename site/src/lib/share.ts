// Share links: plain URLs of each network's own share page, nothing loaded from them. Used at build time (the links
// a page ships with) and in the browser (the same links for the address the visitor is actually on).

export const shareNetworks = ['telegram', 'whatsapp', 'facebook', 'x'] as const;
export type ShareNetwork = (typeof shareNetworks)[number];

export const shareNetworkNames: Record<ShareNetwork | 'instagram', string> = {
  telegram: 'Telegram',
  whatsapp: 'WhatsApp',
  facebook: 'Facebook',
  x: 'X',
  instagram: 'Instagram',
};

/** Instagram has no share page for links: the visitor pastes the copied link into a message there. */
export const instagramInbox = 'https://www.instagram.com/direct/inbox/';

export function shareUrl(network: ShareNetwork, url: string, title: string): string {
  const u = encodeURIComponent(url);
  const t = encodeURIComponent(title);
  switch (network) {
    case 'telegram': return `https://t.me/share/url?url=${u}&text=${t}`;
    case 'whatsapp': return `https://wa.me/?text=${encodeURIComponent(`${title} ${url}`)}`;
    case 'facebook': return `https://www.facebook.com/sharer/sharer.php?u=${u}`;
    case 'x': return `https://x.com/intent/post?url=${u}&text=${t}`;
  }
}

/** Browser only: put text on the clipboard; false when the browser refuses. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
