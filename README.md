LingBuzz RSS
============

Michael Yoshitaka Erlewine (mitcho)

Written in 2026 largely using OpenAI Codex, based on code written manually in 2013--2015

Cloudflare Worker that creates an RSS feed from the LingBuzz listing. A scheduled
run refreshes the cached entry data and stores the finished XML in Cloudflare KV.
Feed requests are served from that XML snapshot and do not contact LingBuzz.

Running now at `https://lingbuzzrss.mitcho.com` .

Notes for users
---------------

* The feed excludes external listings shown on the website (ROA + Semantics Archive). Semantics Archive already has its own RSS feed.
* If you like this feed, you would probably also enjoy [my Linguist List RSS feeds](https://mitcho.com/blog/projects/better-linguist-list-rss-feeds/).

Usage for hackers
-----------------

See [INSTALL.md](INSTALL.md) for local setup, KV creation, and deployment.
