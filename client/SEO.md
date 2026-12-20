# Gethéva technical SEO

The application does not publish a production sitemap until a verified public
domain is configured. Generate it at deployment time with:

```powershell
$env:VITE_PUBLIC_SITE_URL = 'https://verified.example'
npm run seo:sitemap
```

The generator rejects localhost, loopback, malformed, and non-HTTP(S) values.
It writes `client/public/sitemap.xml` containing only the ten public routes.
Do not commit a generated sitemap with a placeholder or local hostname.

`robots.txt` intentionally allows crawling. Operational route privacy is
handled by the Stage 1 `noindex, nofollow` metadata so crawlers can receive
those directives instead of being blocked by robots rules.
