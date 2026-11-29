Cloudflare Worker installation
==============================

The Worker refreshes the LingBuzz data hourly and stores both entry JSON and the
finished RSS XML in a Cloudflare KV namespace. Feed requests serve the latest XML
snapshot. A failed scheduled refresh leaves the last good feed in KV.

Requirements
------------

* Node.js and npm
* A Cloudflare account with Workers and KV enabled

Setup and deploy
----------------

1. Install dependencies:

   ```sh
   npm install
   ```

2. Authenticate Wrangler with Cloudflare:

   ```sh
   npx wrangler login
   ```

3. Create the production KV namespace:

   ```sh
   npx wrangler kv namespace create LINGBUZZ_CACHE
   ```

   Copy the returned namespace ID into `wrangler.jsonc`.

4. Set `FEED_URL` in `wrangler.jsonc` to the public feed URL. It is currently
   configured as `https://lingbuzzrss.mitcho.com/lingbuzz.xml`.

5. Deploy the Worker:

   ```sh
   npm run deploy
   ```

The hourly Cron Trigger is configured in `wrangler.jsonc` and runs at minute 0
of each hour in UTC. The first successful scheduled run populates KV and makes
the feed available. Until then, feed requests return HTTP 503. The feed is
served at `/lingbuzz.xml`. The top-level URL serves a landing page, and `/feed.xsl`
serves the stylesheet used to display the feed in a browser.

Local development
-----------------

Install dependencies with `npm install`, then start the local Worker with the
scheduled-event test route enabled:

```sh
npx wrangler dev --test-scheduled
```

In another terminal, trigger one refresh and then request the generated feed:

```sh
curl -i 'http://localhost:8787/cdn-cgi/local/scheduled?format=json'
curl -i http://localhost:8787/lingbuzz.xml
```

The refresh fetches the live LingBuzz pages, but Wrangler uses local KV state by
default. This does not populate or modify the production namespace. The
`/cdn-cgi/local/scheduled` route is only for local development.

The `0 * * * *` trigger runs at the start of each hour in UTC. The feed returns
HTTP 503 until the first successful scheduled refresh; after that, a failed
refresh leaves the previous feed snapshot available.
