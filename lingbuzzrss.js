// LingBuzz RSS Cloudflare Worker
// Michael Yoshitaka Erlewine <mitcho@mitcho.com>
// Written by OpenAI Codex 2026, based on my public domain code from 2013--2017
// https://github.com/mitcho/lingbuzzrss/

import { load } from "cheerio";
import RSS from "rss";

const LINGBUZZ = "https://ling.auf.net/lingbuzz";
const DOMAIN = "https://ling.auf.net";
const HEADERS = {
	"User-Agent": "LingBuzz RSS feed; http://github.com/mitcho/lingbuzzrss",
};
const FEED_KEY = "feed:lingbuzz";
const STYLESHEET_PI = '<?xml-stylesheet type="text/xsl" href="/feed.xsl"?>';
const FEED_STYLESHEET = `<?xml version="1.0" encoding="UTF-8"?>
<xsl:stylesheet version="1.0"
	xmlns:xsl="http://www.w3.org/1999/XSL/Transform">
	<xsl:output method="html" encoding="UTF-8" />
	<xsl:template match="/rss/channel">
		<html>
			<head>
				<title><xsl:value-of select="title" /></title>
				<meta name="viewport" content="width=device-width, initial-scale=1" />
				<style>
					body { max-width: 760px; margin: 2rem auto; padding: 0 1rem; font: 16px/1.55 system-ui, sans-serif; color: #222; }
					h1, h2 { line-height: 1.25; }
					article { border-top: 1px solid #ddd; padding: 1rem 0; }
					a { color: #075985; }
					.meta, .categories { color: #555; font-size: .9rem; }
				</style>
			</head>
			<body>
				<h1><xsl:value-of select="title" /></h1>
				<p><xsl:value-of select="description" /></p>
				<p><a href="https://feeds.feedburner.com/lingbuzz">Subscribe to this RSS feed</a></p>
				<main>
					<xsl:for-each select="item">
						<article>
							<h2><a href="{link}"><xsl:value-of select="title" /></a></h2>
							<p class="meta"><xsl:value-of select="author" /><xsl:if test="pubDate"> · <xsl:value-of select="pubDate" /></xsl:if></p>
							<p><xsl:value-of select="description" /></p>
							<p class="categories"><xsl:for-each select="category"><xsl:if test="position() &gt; 1"> · </xsl:if><xsl:value-of select="." /></xsl:for-each></p>
						</article>
					</xsl:for-each>
				</main>
			</body>
		</html>
	</xsl:template>
</xsl:stylesheet>`;
const TWEETLENGTH = 280;
const URLLENGTH = 35; // the length of a LingBuzz URL

function addStylesheetInstruction(xml) {
	if (xml.includes("<?xml-stylesheet")) return xml;
	const declarationEnd = xml.indexOf("?>");
	if (xml.startsWith("<?xml") && declarationEnd !== -1) {
		return `${xml.slice(0, declarationEnd + 2)}\n${STYLESHEET_PI}\n${xml.slice(declarationEnd + 2)}`;
	}
	return `${STYLESHEET_PI}\n${xml}`;
}

function prepareFeedXml(xml, feedUrl) {
	const withStylesheet = addStylesheetInstruction(xml);
	return withStylesheet.replace(
		/(<atom:link\b[^>]*\bhref=")[^"]*(")/,
		(_match, prefix, suffix) => `${prefix}${feedUrl}${suffix}`,
	);
}

function landingPage() {
	return `<!doctype html>
<html lang="en">
	<head>
		<meta charset="utf-8">
		<meta name="viewport" content="width=device-width, initial-scale=1">
		<title>LingBuzz RSS</title>
		<style>
			body { max-width: 640px; margin: 12vh auto; padding: 0 1.25rem; font: 17px/1.6 system-ui, sans-serif; color: #222; }
			a { color: #075985; }
		</style>
	</head>
	<body>
		<h1>LingBuzz RSS</h1>
		<p>This site hosts the LingBuzz RSS feed.</p>
		<ul>
			<li><a href="https://feeds.feedburner.com/lingbuzz">View or subscribe to the RSS feed</a></li>
			<li><a href="https://github.com/mitcho/lingbuzzrss">Source code on GitHub</a></li>
		</ul>
	</body>
</html>`;
}

function getShortAuthors(authors) {
	if (authors.length === 1) return authors[0];

	const lastNames = authors.map((author) => author.split(", ")[0]);
	if (lastNames.length === 2) return `${lastNames[0]} & ${lastNames[1]}`;
	if (lastNames.length > 2) return `${lastNames[0]} et al`;
	return "";
}

// Retained for the deprecated Twitter variant; the Worker does not publish it.
function formatTwitterItem(feedItem) {
	let title = `${feedItem.shortAuthor}: ${feedItem.title}`;
	if (title.length > TWEETLENGTH - URLLENGTH) {
		title = `${title.substr(0, TWEETLENGTH - URLLENGTH - 1)}...`;
	}
	title = `${title} ${feedItem.url}`;

	const categories = feedItem.categories.map((category) =>
		category.replace(/[^\w_]/g, ""),
	);
	while (categories.length) {
		const category = categories.shift();
		if (title.length + category.length + 2 < TWEETLENGTH) {
			title += ` #${category}`;
		} else {
			break;
		}
	}
	return title;
}

function getListingItem(entryHtml) {
	const $ = load(entryHtml);
	const entry = $(entryHtml);
	const authors = entry
		.find("td:nth-child(1) a")
		.map((_index, element) => $(element).text().trim())
		.get();
	const status = entry.find("td:nth-child(2)").text().trim();
	const link = entry.find("td:nth-child(4) > a").first();
	const path = link.attr("href");
	if (!path) return null;
	const href = new URL(path, DOMAIN);
	const match = href.pathname.match(/^\/lingbuzz\/(\d+)\/?$/);
	if (!match) return null;

	const cacheKey = match[1];
	const source = href.searchParams.get("repo") || "lingbuzz";
	return {
		cacheKey,
		status,
		item: {
			title: link.text().trim(),
			description: "",
			url: href.href,
			author: authors.join("; "),
			shortAuthor: getShortAuthors(authors),
			source,
			guid: cacheKey,
			categories: [],
		},
	};
}

async function fetchFullItem(listingItem) {
	const response = await fetch(listingItem.item.url, { headers: HEADERS });
	if (!response.ok) {
		throw new Error(
			`LingBuzz entry ${listingItem.cacheKey} returned HTTP ${response.status}`,
		);
	}

	const $ = load(await response.text());
	const item = listingItem.item;
	const keywords = $("table tr:contains(Keywords:) td:nth-child(2)").text().trim();
	item.categories = keywords.split(", ");

	const versions = $("table tr:contains(Previous versions:) td:nth-child(2) a");
	item.guid = `${listingItem.cacheKey}v${versions.length + 1}`;

	item.description = $("div.abstract").text().trim();
	return item;
}

async function getFeedItem(listingItem, env) {
	if (listingItem.item.source !== "lingbuzz") return listingItem.item;

	const cacheKey = `entry:${listingItem.cacheKey}`;
	const cachedJson = await env.LINGBUZZ_CACHE.get(cacheKey);
	if (cachedJson && listingItem.status !== "freshly changed") {
		const cachedItem = JSON.parse(cachedJson);
		// An empty description may come from a failed parse, so fetch it again.
		if (
			cachedItem.description &&
			cachedItem.title === listingItem.item.title &&
			cachedItem.author === listingItem.item.author
		) {
			return cachedItem;
		}
	}

	const item = await fetchFullItem(listingItem);
	await env.LINGBUZZ_CACHE.put(cacheKey, JSON.stringify(item));
	return item;
}

async function refreshFeed(env) {
	const listingResponse = await fetch(LINGBUZZ, { headers: HEADERS });
	if (!listingResponse.ok) {
		throw new Error(`LingBuzz listing returned HTTP ${listingResponse.status}`);
	}

	const $ = load(await listingResponse.text());
	const entries = $("table.articles").first().find("tr").toArray();
	const listingItems = entries.map((entry) => getListingItem(entry)).filter(Boolean);
	// Fail the refresh rather than replacing the last good feed with an empty one.
	if (listingItems.length === 0) {
		throw new Error("No articles found in the LingBuzz listing");
	}
	const feedItems = await Promise.all(
		listingItems.map((item) => getFeedItem(item, env)),
	);

	const feed = new RSS({
		title: "LingBuzz",
		description: "archive of linguistics articles",
		feed_url: env.FEED_URL || "https://lingbuzzrss.mitcho.com/lingbuzz.xml",
		site_url: LINGBUZZ,
		webMaster: "mitcho@mitcho.com (Michael Yoshitaka Erlewine)",
		language: "en",
		categories: ["linguistics"],
		pubDate: new Date(),
		ttl: "60",
	});

	for (const item of feedItems) {
		if (item.source === "lingbuzz") feed.item(item);
	}

	// Publish the new snapshot only after the full refresh and XML generation
	// succeed, leaving the previous snapshot available if an update fails.
	const feedUrl = env.FEED_URL || "https://lingbuzzrss.mitcho.com/lingbuzz.xml";
	await env.LINGBUZZ_CACHE.put(FEED_KEY, prepareFeedXml(feed.xml(), feedUrl));
}

export default {
	async fetch(request, env) {
		const url = new URL(request.url);
		const headOnly = request.method === "HEAD";
		const respond = (body, init) =>
			new Response(headOnly ? null : body, init);

		if (request.method !== "GET" && !headOnly) {
			return respond("Not found", { status: 404 });
		}

		if (url.pathname === "/") {
			return respond(landingPage(), {
				headers: {
					"Content-Type": "text/html; charset=utf-8",
					"Cache-Control": "public, max-age=3600",
				},
			});
		}

		if (url.pathname === "/feed.xsl") {
			return respond(FEED_STYLESHEET, {
				headers: {
					"Content-Type": "text/xsl; charset=utf-8",
					"Cache-Control": "public, max-age=3600",
				},
			});
		}

		if (url.pathname !== "/lingbuzz.xml") {
			return respond("Not found", { status: 404 });
		}

		const xml = await env.LINGBUZZ_CACHE.get(FEED_KEY);
		if (xml === null) {
			return respond("The feed has not been generated yet.", {
				status: 503,
				headers: { "Retry-After": "3600", "Content-Type": "text/plain; charset=utf-8" },
			});
		}

		const feedUrl = env.FEED_URL || "https://lingbuzzrss.mitcho.com/lingbuzz.xml";
		return respond(prepareFeedXml(xml, feedUrl), {
			headers: {
				"Content-Type": "application/rss+xml; charset=utf-8",
				"Cache-Control": "public, max-age=300",
			},
		});
	},

	async scheduled(_controller, env, context) {
		context.waitUntil(refreshFeed(env));
	},
};

// Exported for maintainers who may need the retired Twitter title formatting;
// the Worker does not expose a Twitter feed endpoint.
export { formatTwitterItem };
