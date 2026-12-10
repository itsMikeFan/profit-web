/**
 * The app is static files; this Worker only answers /api/off/*, a pass-through to Open Food Facts so the
 * phone needs no CORS support from OFF and every request carries the User-Agent OFF asks apps to send.
 * Only the barcode or the search words reach OFF, like in the Android app.
 */
interface Env { ASSETS: { fetch: (r: Request) => Promise<Response> } }

const OFF = 'https://world.openfoodfacts.org'
const FIELDS = 'code,product_name,product_name_en,brands,nutriments,serving_quantity'
const UA = 'ProFit-web/1.0 (https://github.com/itsMikeFan/profit-web)'

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    let target: string | null = null
    const product = url.pathname.match(/^\/api\/off\/product\/(\d{4,20})$/)
    if (product) target = `${OFF}/api/v2/product/${product[1]}?fields=${FIELDS}`
    else if (url.pathname === '/api/off/search') {
      const q = (url.searchParams.get('q') ?? '').trim().slice(0, 100)
      if (q) target = `${OFF}/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=20&fields=${FIELDS}`
    }
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request)
    if (!target || request.method !== 'GET') return new Response('Not found', { status: 404 })
    const res = await fetch(target, { headers: { 'User-Agent': UA, Accept: 'application/json' }, cf: { cacheTtl: 86400, cacheEverything: true } } as RequestInit)
    return new Response(res.body, { status: res.status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=3600' } })
  },
}
