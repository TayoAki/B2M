export type LinkResult = { publicToken: string; institution: string | null } | { cancelled: true; error?: string };

type Handler = { open: () => void; destroy: () => void };
type PlaidGlobal = {
  create: (o: {
    token: string;
    onSuccess: (publicToken: string, metadata: { institution?: { name?: string } | null }) => void;
    onExit: (err: { display_message?: string | null } | null) => void;
    onLoad?: () => void;
  }) => Handler;
};

const SRC = 'https://cdn.plaid.com/link/v2/stable/link-initialize.js';
let loading: Promise<PlaidGlobal> | null = null;

/** Plaid's script must come from its CDN, so it is loaded the first time someone connects. */
function load(): Promise<PlaidGlobal> {
  const w = globalThis as unknown as { Plaid?: PlaidGlobal; document?: Document };
  if (w.Plaid) return Promise.resolve(w.Plaid);
  loading ??= new Promise((resolve, reject) => {
    const s = w.document!.createElement('script');
    s.src = SRC;
    s.async = true;
    s.onload = () => (w.Plaid ? resolve(w.Plaid) : reject(new Error('Plaid did not load.')));
    s.onerror = () => {
      loading = null;
      reject(new Error('Could not load Plaid. Check your connection.'));
    };
    w.document!.head.appendChild(s);
  });
  return loading;
}

/** Opens Plaid Link in the browser. */
export async function openPlaidLink(token: string): Promise<LinkResult> {
  const Plaid = await load();
  return new Promise((resolve) => {
    let handler: Handler | null = null;
    handler = Plaid.create({
      token,
      onSuccess: (publicToken, metadata) => {
        resolve({ publicToken, institution: metadata.institution?.name ?? null });
        handler?.destroy();
      },
      onExit: (err) => {
        resolve({ cancelled: true, error: err?.display_message || undefined });
        handler?.destroy();
      },
      onLoad: () => handler?.open(),
    });
  });
}
