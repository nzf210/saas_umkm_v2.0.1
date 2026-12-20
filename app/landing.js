const esc = (s) => String(s).replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

const DEFAULT_PLANS = [
  { name: 'Starter', features: ['Kasir & katalog', 'Stok satu outlet', 'Laporan dasar'] },
  { name: 'Growth', features: ['Multi-outlet & transfer stok', 'Invoice PDF & WhatsApp', 'Laporan lengkap + export Excel'] },
  { name: 'Scale', features: ['Semua fitur Growth', 'Rekonsiliasi pembayaran', 'Dukungan prioritas'] },
];

const STYLES = `
  :root { --ink:#0f172a; --muted:#475569; --brand:#0f766e; --bg:#f8fafc; }
  * { box-sizing:border-box; }
  body { margin:0; font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif; color:var(--ink); background:var(--bg); line-height:1.6; }
  header, main, footer { max-width:960px; margin:0 auto; padding:0 20px; }
  header { display:flex; align-items:center; justify-content:space-between; padding-top:20px; }
  .brand { font-weight:700; font-size:1.1rem; color:var(--brand); text-decoration:none; }
  .hero { padding:56px 0 32px; }
  .hero h1 { font-size:clamp(1.6rem,4vw,2.6rem); line-height:1.2; margin:0 0 12px; }
  .hero p { color:var(--muted); max-width:60ch; margin:0 0 24px; }
  .btn { display:inline-block; background:var(--brand); color:#fff; padding:10px 20px; border-radius:8px; text-decoration:none; font-weight:600; border:0; cursor:pointer; font-size:1rem; }
  .btn-outline { background:transparent; color:var(--brand); border:1px solid var(--brand); }
  section { padding:32px 0; }
  h2 { font-size:1.5rem; margin:0 0 16px; }
  .grid { display:grid; gap:16px; grid-template-columns:repeat(auto-fit,minmax(240px,1fr)); }
  .card { background:#fff; border:1px solid #e2e8f0; border-radius:12px; padding:20px; }
  .card h3 { margin:0 0 8px; }
  .price { font-size:1.4rem; font-weight:700; margin:0 0 12px; }
  .price span { font-size:.85rem; font-weight:400; color:var(--muted); }
  .card ul { padding-left:18px; color:var(--muted); margin:0 0 16px; }
  .badge { display:inline-block; font-size:.75rem; font-weight:600; color:#92400e; background:#fef3c7; border-radius:999px; padding:2px 10px; margin:0 0 12px; }
  details { background:#fff; border:1px solid #e2e8f0; border-radius:12px; padding:12px 20px; margin:0 0 12px; }
  summary { cursor:pointer; font-weight:600; }
  details p { margin:8px 0 0; }
  .muted { color:var(--muted); }
  form.trial { display:flex; flex-wrap:wrap; gap:12px; max-width:520px; }
  form.trial input { flex:1 1 200px; padding:10px 12px; border:1px solid #cbd5e1; border-radius:8px; font-size:1rem; }
  #trial-msg { min-height:1.5em; font-weight:600; }
  footer { padding:32px 20px 48px; color:var(--muted); font-size:.9rem; }
`;

export function renderOgImage({ title = 'SaaS UMKM AI' } = {}) {
  const words = String(title).slice(0, 90).split(/\s+/).filter(Boolean);
  const lines = [];
  for (const word of words) {
    const last = lines[lines.length - 1];
    if (last !== undefined && `${last} ${word}`.length <= 26) lines[lines.length - 1] = `${last} ${word}`;
    else if (lines.length < 3) lines.push(word);
  }
  const titleLines = lines.map((line, i) => `<text x="80" y="${230 + i * 78}" font-family="system-ui, sans-serif" font-size="64" font-weight="700" fill="#ffffff">${esc(line)}</text>`).join('\n  ');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" role="img" aria-label="${esc(title)}">
  <rect width="1200" height="630" fill="#0f766e"/>
  <rect y="510" width="1200" height="120" fill="#0b5d57"/>
  ${titleLines}
  <text x="80" y="420" font-family="system-ui, sans-serif" font-size="32" fill="#ccfbf1">Kasir · Stok · Invoice · Laporan</text>
  <text x="80" y="580" font-family="system-ui, sans-serif" font-size="28" font-weight="600" fill="#ffffff">SaaS UMKM AI</text>
</svg>
`;
}

const PRICING_FAQ = [
  ['Apakah ada masa trial?', 'Ya, 14 hari gratis. Daftar dengan email, verifikasi, lalu langsung pakai.'],
  ['Apakah harga di halaman ini final?', 'Belum. Semua harga masih draft dan dapat berubah; harga final ditetapkan tim kami sesuai kebutuhan usaha Anda.'],
  ['Bagaimana cara memilih atau mengganti paket?', 'Mulai trial dengan paket mana pun, lalu hubungi tim kami untuk penyesuaian paket dan penagihan.'],
];

export function trialHref({ plan, source = 'site', medium = 'cta', campaign = 'trial' } = {}) {
  const params = new URLSearchParams();
  if (plan) params.set('plan', plan);
  params.set('utm_source', source);
  params.set('utm_medium', medium);
  params.set('utm_campaign', campaign);
  return `/?${params}#coba-gratis`;
}

export function plansFromEnv(env = process.env) {
  if (!env.UMKM_PRICING) return DEFAULT_PLANS;
  try {
    const parsed = JSON.parse(env.UMKM_PRICING);
    return Array.isArray(parsed) && parsed.length ? parsed : DEFAULT_PLANS;
  } catch {
    return DEFAULT_PLANS;
  }
}

function ogImageUrl(baseUrl, title) {
  return `${baseUrl.replace(/\/$/, '')}/og-image.svg?title=${encodeURIComponent(title)}`;
}

export function renderLanding({ baseUrl = '', plans = plansFromEnv() } = {}) {
  const canonical = `${baseUrl.replace(/\/$/, '')}/`;
  const ogTitle = 'SaaS UMKM AI — Kasir, Stok, dan Keuangan UMKM';
  const ogImage = ogImageUrl(baseUrl, ogTitle);
  const description = 'SaaS UMKM AI: kelola kasir, stok multi-outlet, invoice, dan laporan keuangan usaha Anda dalam satu aplikasi. Coba gratis 14 hari.';
  const planCards = plans.map((p) => `
      <article class="card">
        <h3>${esc(p.name)}</h3>
        <p class="price">${p.price ? esc(p.price) : 'Hubungi sales'}${p.price && p.period ? `<span>${esc(p.period)}</span>` : ''}</p>
        <ul>${(p.features || []).map((f) => `<li>${esc(f)}</li>`).join('')}</ul>
        <a class="btn btn-outline" href="${esc(trialHref({ plan: p.name, source: 'landing', medium: 'pricing-card' }))}">Mulai trial</a>
      </article>`).join('');
  return `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>SaaS UMKM AI — Kasir, Stok, dan Keuangan UMKM dalam Satu Aplikasi</title>
<meta name="description" content="${esc(description)}">
<meta name="robots" content="index, follow">
<meta name="theme-color" content="#0f766e">
<link rel="canonical" href="${esc(canonical)}">
<meta property="og:type" content="website">
<meta property="og:locale" content="id_ID">
<meta property="og:site_name" content="SaaS UMKM AI">
<meta property="og:title" content="${esc(ogTitle)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:image" content="${esc(ogImage)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="SaaS UMKM AI">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${esc(ogImage)}">
<script type="application/ld+json">${JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        name: 'SaaS UMKM AI',
        url: canonical,
        logo: ogImage,
      },
      {
        '@type': 'SoftwareApplication',
        name: 'SaaS UMKM AI',
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'Web',
        description,
        url: canonical,
        image: ogImage,
        offers: { '@type': 'Offer', priceCurrency: 'IDR', price: '0', description: 'Trial gratis 14 hari' },
      },
    ],
  })}</script>
<style>${STYLES}</style>
</head>
<body>
<header>
  <a class="brand" href="/">SaaS UMKM AI</a>
  <a class="btn" href="${esc(trialHref({ source: 'landing', medium: 'header' }))}">Coba gratis</a>
</header>
<main>
  <div class="hero">
    <h1>Kasir, stok, dan keuangan UMKM dalam satu aplikasi</h1>
    <p>Catat penjualan, pantau stok tiap outlet, kirim invoice, dan lihat laporan usaha tanpa pindah-pindah aplikasi. Multi-tenant, aman, dan siap dipakai di Indonesia.</p>
    <a class="btn" href="${esc(trialHref({ source: 'landing', medium: 'hero' }))}">Mulai trial 14 hari</a>
  </div>
  <section id="fitur">
    <h2>Kenapa SaaS UMKM AI</h2>
    <div class="grid">
      <article class="card"><h3>Kasir & pembayaran</h3><p class="muted">Checkout cepat, diskon, pajak, tunai dan QRIS.</p></article>
      <article class="card"><h3>Stok multi-outlet</h3><p class="muted">Stok per outlet, transfer antar outlet, kartu stok.</p></article>
      <article class="card"><h3>Invoice & WhatsApp</h3><p class="muted">Invoice PDF, kirim email, notifikasi WhatsApp.</p></article>
      <article class="card"><h3>Laporan & keuangan</h3><p class="muted">Laporan harian, produk terlaris, hutang-piutang, export Excel.</p></article>
    </div>
  </section>
  <section id="studi-kasus">
    <h2>Studi kasus</h2>
    <div class="grid">
      <article class="card"><h3>Toko retail multi-cabang</h3><p class="muted">Stok tiap cabang terpantau, transfer gudang ke outlet tercatat, tutup buku harian tanpa rekap manual.</p></article>
      <article class="card"><h3>Distributor kecil</h3><p class="muted">Invoice pelanggan langsung dikirim, pembayaran parsial terlacak, piutang jatuh tempo terlihat.</p></article>
    </div>
  </section>
  <section id="harga">
    <h2>Harga</h2>
    <div class="grid">${planCards}
    </div>
    <p class="muted">Harga fleksibel, diatur oleh tim kami sesuai kebutuhan usaha Anda.</p>
  </section>
  <section id="coba-gratis">
    <h2>Coba gratis 14 hari</h2>
    <p class="muted">Daftar dengan email, verifikasi, lalu langsung pakai.</p>
    <form class="trial" id="trial-form" action="/api/v1/auth/register" method="post">
      <input type="email" name="email" placeholder="Email" required autocomplete="email">
      <input type="password" name="password" placeholder="Password (min. 8 karakter)" minlength="8" required autocomplete="new-password">
      <button class="btn" type="submit">Daftar trial</button>
    </form>
    <p id="trial-msg" role="status"></p>
  </section>
</main>
<footer>© ${new Date().getFullYear()} SaaS UMKM AI · Dibuat untuk UMKM Indonesia.</footer>
<script>
  document.getElementById('trial-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const msg = document.getElementById('trial-msg');
    const r = await fetch(f.getAttribute('action'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: f.email.value, password: f.password.value }),
    });
    const j = await r.json().catch(() => ({}));
    msg.textContent = r.ok ? 'Berhasil! Cek email Anda untuk verifikasi.' : (j.error || 'Pendaftaran gagal, coba lagi.');
  });
</script>
</body>
</html>
`;
}

export function renderPricing({ baseUrl = '', plans = plansFromEnv() } = {}) {
  const canonical = `${baseUrl.replace(/\/$/, '')}/harga`;
  const ogTitle = 'Harga — SaaS UMKM AI';
  const ogImage = ogImageUrl(baseUrl, ogTitle);
  const description = 'Harga SaaS UMKM AI: pilih paket Starter, Growth, atau Scale untuk kasir, stok multi-outlet, invoice, dan laporan keuangan usaha Anda. Coba gratis 14 hari.';
  const planCards = plans.map((p) => `
      <article class="card">
        <h3>${esc(p.name)}</h3>
        <p class="badge">Harga draft</p>
        <p class="price">${p.price ? esc(p.price) : 'Hubungi sales'}${p.price && p.period ? `<span>${esc(p.period)}</span>` : ''}</p>
        <ul>${(p.features || []).map((f) => `<li>${esc(f)}</li>`).join('')}</ul>
        <a class="btn" href="${esc(trialHref({ plan: p.name, source: 'pricing', medium: 'tier-card' }))}">Mulai trial ${esc(p.name)}</a>
      </article>`).join('');
  const faq = PRICING_FAQ.map(([q, a]) => `
      <details>
        <summary>${esc(q)}</summary>
        <p class="muted">${esc(a)}</p>
      </details>`).join('');
  return `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Harga — SaaS UMKM AI</title>
<meta name="description" content="${esc(description)}">
<meta name="robots" content="index, follow">
<meta name="theme-color" content="#0f766e">
<link rel="canonical" href="${esc(canonical)}">
<meta property="og:type" content="website">
<meta property="og:locale" content="id_ID">
<meta property="og:site_name" content="SaaS UMKM AI">
<meta property="og:title" content="${esc(ogTitle)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:image" content="${esc(ogImage)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(ogTitle)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${esc(ogImage)}">
<script type="application/ld+json">${JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: PRICING_FAQ.map(([q, a]) => ({
      '@type': 'Question',
      name: q,
      acceptedAnswer: { '@type': 'Answer', text: a },
    })),
  })}</script>
<style>${STYLES}</style>
</head>
<body>
<header>
  <a class="brand" href="/">SaaS UMKM AI</a>
  <a class="btn" href="${esc(trialHref({ source: 'pricing', medium: 'header' }))}">Coba gratis</a>
</header>
<main>
  <div class="hero">
    <h1>Harga</h1>
    <p>Pilih paket sesuai skala usaha Anda. Semua paket bisa dicoba gratis 14 hari.</p>
  </div>
  <section id="paket">
    <div class="grid">${planCards}
    </div>
    <p class="muted">Harga di atas masih draft dan dapat berubah. Harga final ditetapkan tim kami sesuai kebutuhan usaha Anda.</p>
  </section>
  <section id="faq">
    <h2>FAQ</h2>${faq}
  </section>
</main>
<footer>© ${new Date().getFullYear()} SaaS UMKM AI · Dibuat untuk UMKM Indonesia.</footer>
</body>
</html>
`;
}
