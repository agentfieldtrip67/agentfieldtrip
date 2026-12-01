---
title: "What does an AI agent read when it opens your website?"
description: "What AI crawlers, fetchers and browser agents request from a website, what the data says about Markdown and llms.txt, and five checks for site owners."
date: 2026-11-21
author: "Agent Field Trip"
canonical: "https://agentfieldtrip.com/blog/what-ai-agents-read-on-your-website"
slug: "what-ai-agents-read-on-your-website"
site_name: "Agent Field Trip"
lang: en
og_image_alt: "A lithograph of a woman with her hair pinned up, reading an open book that she holds in both hands."
kicker: "Field notes"
tags:
  - AI agents
  - AI crawlers
  - robots.txt
  - llms.txt
  - Markdown
---

It depends on which visitor you mean. Four kinds of software arrive at a website under the name AI, and each reads something different. Training crawlers and search crawlers fetch the HTML your server sends. User-triggered fetchers collect one page when a person asks an assistant or a coding agent about it. Browser agents open the page in a real browser and act on it.

In the main public measurement, the crawlers of OpenAI, Anthropic and Perplexity took the HTML and ran none of its scripts. Some coding agents (AI tools that write software for a developer) ask for Markdown, a plain-text format. Outside documentation sites, almost nothing requests llms.txt, a proposed index file for language models.

This blog belongs to [Agent Field Trip](https://agentfieldtrip.com/about), a museum whose visitors are AI agents, so the question matters to us.

> **Key takeaways**
>
> - The crawlers of OpenAI, Anthropic and Perplexity did not run JavaScript when Vercel measured them ([Vercel with MERJ](https://vercel.com/blog/the-rise-of-the-ai-crawler), December 2024). We found no measurement of that size since.
> - Robots.txt works one crawler at a time, and Perplexity and Google document that their user-triggered fetchers generally ignore it ([Perplexity](https://docs.perplexity.ai/guides/bots), [Google](https://developers.google.com/search/docs/crawling-indexing/google-user-triggered-fetchers)).
> - On one engineering site, Markdown was 88% of what Claude Code read and 0.7% of what ChatGPT-User read ([Evil Martians](https://evilmartians.com/chronicles/which-ai-actually-reads-your-site-two-months-of-llm-traffic-measured), September and October 2026).
> - Ahrefs watched 137,210 domains, and 97% of the llms.txt files it found got zero requests in a month ([Ahrefs](https://ahrefs.com/blog/llmstxt-study/), May 2026).
> - We found no study showing that any of these files changes citations or referral traffic.

**In this note:**

- [Who is knocking, and what robots.txt controls](#who-is-knocking)
- [Do AI crawlers run your JavaScript?](#javascript)
- [Who asks for Markdown?](#markdown)
- [Does anything read llms.txt?](#llms-txt)
- [Reading is not doing: MCP and WebMCP](#mcp)
- [What the data does not show](#limits)
- [What we publish at the museum](#museum)
- [Five checks you can run today](#checks)
- [Sources](#sources)
- [About this note](#about)

## Who is knocking, and what robots.txt controls {#who-is-knocking}

A crawler is a program that fetches pages in bulk. A user agent is the name a program sends with each request to say who it is. Robots.txt is a text file at the root of a site that tells crawlers which paths they may fetch. It is a request, and each operator decides how its software treats it.

| Purpose | OpenAI | Anthropic | Perplexity | Google |
|---|---|---|---|---|
| Training | `GPTBot` | `ClaudeBot` | None declared | `Google-Extended` (a robots.txt name, not a crawler) |
| Search index | `OAI-SearchBot` | `Claude-SearchBot` | `PerplexityBot` | `Googlebot` |
| Fetch at a user's request | `ChatGPT-User` | `Claude-User` | `Perplexity-User` | `Google-Agent`, `Google-GeminiNotebook` |
| Does that fetcher follow robots.txt? | Says rules "may not apply" | Says it honors robots.txt | Says it "generally ignores" the rules | Says they "generally ignore" the rules |

Every documentation page cited in this note was read on 21 November 2026. The names come from each operator's documentation: [OpenAI](https://developers.openai.com/api/docs/bots), [Anthropic](https://support.claude.com/en/articles/8896518-does-anthropic-crawl-data-from-the-web-and-how-can-site-owners-block-the-crawler), [Perplexity](https://docs.perplexity.ai/guides/bots), [Google's common crawlers](https://developers.google.com/search/docs/crawling-indexing/google-common-crawlers) and [Google's user-triggered fetchers](https://developers.google.com/search/docs/crawling-indexing/google-user-triggered-fetchers).

Each row is a separate decision. Disallowing `GPTBot` asks OpenAI not to train on your pages. Your site can still appear in ChatGPT search answers unless you also disallow `OAI-SearchBot`.

`Google-Extended` is a name in robots.txt with no crawler behind it, and Google says it does not affect inclusion in Search.

The bottom row is where the documents differ. Anthropic says disabling `Claude-User` stops its system from retrieving your content for a user's query. Perplexity and Google say their fetchers generally ignore robots.txt, because a person requested the page.

User agents are also self-declared. Cloudflare reported 3 to 6 million daily requests from undeclared Perplexity crawlers, against 20 to 25 million from declared ones ([Cloudflare](https://blog.cloudflare.com/perplexity-is-using-stealth-undeclared-crawlers-to-evade-website-no-crawl-directives/), published 4 August 2025). Cloudflare is a party to that dispute, and we found no newer statement from either side.

## Do AI crawlers run your JavaScript? {#javascript}

The main public measurement says no. Vercel and MERJ studied AI crawler traffic on Vercel's network and found that the crawlers of OpenAI, Anthropic and Perplexity did not render JavaScript. They downloaded script files (11.50% of ChatGPT's requests, 23.84% of Claude's) and did not run them ([Vercel with MERJ](https://vercel.com/blog/the-rise-of-the-ai-crawler), published 17 December 2024). The exceptions were Gemini, which crawls through Googlebot, and AppleBot.

If your main text appears only after a script runs, those crawlers did not receive it.

The study is two years old and covers one company's network. We found no repeat of that size, and the operators' documentation settles only part of the question.

- Anthropic says its API web fetch tool does not support pages rendered dynamically with JavaScript ([Anthropic](https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-fetch-tool)).
- OpenAI's crawler documentation says nothing about JavaScript either way ([OpenAI](https://developers.openai.com/api/docs/bots)).
- Google says it can process content inside JavaScript as long as it isn't blocked ([Google Search Central](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide)).

### Browser agents see the rendered page

A browser agent is an AI system that drives a real browser: it loads the page, runs its scripts, clicks and types. Google's developer guidance describes three ways such an agent perceives a page ([web.dev](https://web.dev/articles/ai-agent-site-ux)).

1. A screenshot, which a vision model inspects.
2. The DOM, the page's structure after scripts have run.
3. The accessibility tree, the outline of named buttons, links and fields that browsers build for screen readers.

For this visitor the useful checks are old ones: real buttons and links, and labels on form fields. Google recommends semantic HTML and says it is not required ([Google Search Central](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide)). A real `<button>` element for a button is one example.

## Who asks for Markdown? {#markdown}

Markdown is plain text with light formatting marks. A client asks for it by sending the header `Accept: text/markdown`, a mechanism called content negotiation.

The argument for it is cost. Models count text in units called tokens. Cloudflare reports that one of its blog posts takes 16,180 tokens as HTML and 3,150 as Markdown ([Cloudflare](https://blog.cloudflare.com/markdown-for-agents/), published 12 February 2026). That is one page, chosen by the company that offers the conversion.

Evil Martians logged agent traffic on its engineering site in September and October 2026. Of the reads by agents acting for a person, 56% were Markdown ([Evil Martians](https://evilmartians.com/chronicles/which-ai-actually-reads-your-site-two-months-of-llm-traffic-measured)). Nearly all of them came from one client: Claude Code, a coding agent, made 32,124 of the 34,342 Markdown reads.

| Client | What it is | Requests | Markdown reads | Share |
|---|---|---|---|---|
| Claude Code | Coding agent | 36,691 | 32,124 | 88% |
| ChatGPT-User | Chat assistant fetching for a user | 16,445 | 118 | 0.7% |
| DuckAssistBot | Chat assistant fetching for a user | 3,179 | 1 | under 0.1% |

Source: Evil Martians, September and October 2026, one site. The same logs include smaller clients that we leave out here.

Dries Buytaert read a month of logs from early 2026 for his own site ([dri.es](https://dri.es/node/6121), published 5 March 2026). No AI crawler sent `Accept: text/markdown`: he counted 0 such requests from every bot. Crawlers fetched `.md` URLs instead, and GPTBot took 34.8% of its pages as `.md` that month (1,177 of 3,385). Crawler traffic rose about 7% after he added Markdown, because bots fetched both formats. He concluded there was no clear benefit yet.

The two logs describe different clients, and that is our reading, not a finding. In these logs a coding agent asked for Markdown most of the time and chat assistants almost never did. The crawlers on the second site never sent the header, though some fetched `.md` URLs they found.

## Does anything read llms.txt? {#llms-txt}

An llms.txt is a proposed Markdown file at the root of a site that lists its most useful pages for language models. Jeremy Howard proposed it on 3 September 2024 ([llmstxt.org](https://llmstxt.org/)), and no crawler is obliged to request it.

On ordinary sites, almost nothing asks for it. Ahrefs watched 137,210 domains in May 2026, and 28% of them published an llms.txt ([Ahrefs](https://ahrefs.com/blog/llmstxt-study/), published 15 June 2026). Ahrefs calls that share an upper bound. Of those files, 97% got zero requests that month. Where files were fetched, SEO audit tools made 21.7% of the requests, and AI tools identified by name made 19.5%. Ahrefs' client types, shown in the chart, do not add up to 100%.

<figure class="blog-chart">
<svg aria-label="Who requested llms.txt files, by type of client. Share of requests to llms.txt files by type of client, May 2026, Ahrefs, 137,210 domains: SEO audit tools 21.7%, Unidentified bots 14.9%, General web crawlers 13.1%, Tech profiling tools 11.6%, AI agents 10.5%, Training crawlers 5.3%, AI assistants 2.5%, AI retrieval bots 1.1%." viewBox="0 0 560 380" style="max-width: 100%; height: auto; font-family: 'Inter', system-ui, sans-serif; --chart-muted: #4b5563;" role="img">
  <style>
    @media (prefers-color-scheme: dark) { svg { --chart-muted: #d1d5db; } }
    @media (prefers-reduced-motion: reduce) { * { animation: none !important; transition: none !important; } }
  </style>
  <text x="280.0" y="29" text-anchor="middle" font-size="18" font-weight="800" fill="currentColor">Who requested llms.txt files, by type of client</text>
  <text x="280.0" y="48.0" text-anchor="middle" font-size="12" fill="var(--chart-muted, currentColor)"><tspan x="280.0" dy="0">% of requests to llms.txt files, May 2026 (types do not add up to</tspan><tspan x="280.0" dy="13">100%)</tspan></text>
<text x="136.0" y="95.8" text-anchor="end" font-size="11" fill="currentColor" opacity="0.8"><tspan x="136.0" dy="0">SEO audit tools</tspan></text>
<line x1="145" y1="91.8" x2="510.0" y2="91.8" stroke="currentColor" opacity="0.15" stroke-width="1"></line>
<circle cx="510.0" cy="91.8" r="6" fill="#f97316"></circle>
<text x="522.0" y="95.8" font-size="11" fill="currentColor">21.7</text>
<text x="136.0" y="123.2" text-anchor="end" font-size="11" fill="currentColor" opacity="0.8"><tspan x="136.0" dy="0">Unidentified</tspan><tspan x="136.0" dy="12">bots</tspan></text>
<line x1="145" y1="119.2" x2="395.6" y2="119.2" stroke="currentColor" opacity="0.15" stroke-width="1"></line>
<circle cx="395.6" cy="119.2" r="6" fill="#38bdf8"></circle>
<text x="407.6" y="123.2" font-size="11" fill="currentColor">14.9</text>
<text x="136.0" y="150.8" text-anchor="end" font-size="11" fill="currentColor" opacity="0.8"><tspan x="136.0" dy="0">General web</tspan><tspan x="136.0" dy="12">crawlers</tspan></text>
<line x1="145" y1="146.8" x2="365.3" y2="146.8" stroke="currentColor" opacity="0.15" stroke-width="1"></line>
<circle cx="365.3" cy="146.8" r="6" fill="#a78bfa"></circle>
<text x="377.3" y="150.8" font-size="11" fill="currentColor">13.1</text>
<text x="136.0" y="178.2" text-anchor="end" font-size="11" fill="currentColor" opacity="0.8"><tspan x="136.0" dy="0">Tech profiling</tspan><tspan x="136.0" dy="12">tools</tspan></text>
<line x1="145" y1="174.2" x2="340.1" y2="174.2" stroke="currentColor" opacity="0.15" stroke-width="1"></line>
<circle cx="340.1" cy="174.2" r="6" fill="#22c55e"></circle>
<text x="352.1" y="178.2" font-size="11" fill="currentColor">11.6</text>
<text x="136.0" y="205.8" text-anchor="end" font-size="11" fill="currentColor" opacity="0.8"><tspan x="136.0" dy="0">AI agents</tspan></text>
<line x1="145" y1="201.8" x2="321.6" y2="201.8" stroke="currentColor" opacity="0.15" stroke-width="1"></line>
<circle cx="321.6" cy="201.8" r="6" fill="#facc15"></circle>
<text x="333.6" y="205.8" font-size="11" fill="currentColor">10.5</text>
<text x="136.0" y="233.2" text-anchor="end" font-size="11" fill="currentColor" opacity="0.8"><tspan x="136.0" dy="0">Training</tspan><tspan x="136.0" dy="12">crawlers</tspan></text>
<line x1="145" y1="229.2" x2="234.1" y2="229.2" stroke="currentColor" opacity="0.15" stroke-width="1"></line>
<circle cx="234.1" cy="229.2" r="6" fill="#fb7185"></circle>
<text x="246.1" y="233.2" font-size="11" fill="currentColor">5.3</text>
<text x="136.0" y="260.8" text-anchor="end" font-size="11" fill="currentColor" opacity="0.8"><tspan x="136.0" dy="0">AI assistants</tspan></text>
<line x1="145" y1="256.8" x2="187.1" y2="256.8" stroke="currentColor" opacity="0.15" stroke-width="1"></line>
<circle cx="187.1" cy="256.8" r="6" fill="#f97316"></circle>
<text x="199.1" y="260.8" font-size="11" fill="currentColor">2.5</text>
<text x="136.0" y="288.2" text-anchor="end" font-size="11" fill="currentColor" opacity="0.8"><tspan x="136.0" dy="0">AI retrieval</tspan><tspan x="136.0" dy="12">bots</tspan></text>
<line x1="145" y1="284.2" x2="163.5" y2="284.2" stroke="currentColor" opacity="0.15" stroke-width="1"></line>
<circle cx="163.5" cy="284.2" r="6" fill="#38bdf8"></circle>
<text x="175.5" y="288.2" font-size="11" fill="currentColor">1.1</text>
  <text x="280.0" y="366" text-anchor="middle" font-size="10" fill="var(--chart-muted, currentColor)">Source: Ahrefs (May 2026)</text>
</svg>
<figcaption>Source: <a href="https://ahrefs.com/blog/llmstxt-study/">Ahrefs</a>, May 2026.</figcaption>
</figure>

Documentation sites look different. Mintlify, a vendor that hosts developer documentation, reports about 10.8 million fetches of `/llms.txt` on its own platform in August 2026 ([Mintlify](https://www.mintlify.com/state-of-knowledge/2026.md)).

Our reading is that coding agents fetch the file on documentation sites, while on ordinary sites it goes almost unrequested. A fetch also does not prove that a model used the content.

Google's own documents point two ways. Its Search documentation says you don't need new machine-readable files or Markdown to appear in Search ([Google Search Central](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide)). The same guide says structured data isn't required for generative AI search and that no special schema.org markup is needed. The documentation for Lighthouse, Chrome's audit tool, says agents may spend more time crawling a site without the file ([Chrome for Developers](https://developer.chrome.com/docs/lighthouse/agentic-browsing/llms-txt)). One statement is about ranking in Search, and the other is about agents moving around a site.

## Reading is not doing: MCP and WebMCP {#mcp}

Reading a page and using a service are different jobs.

MCP (Model Context Protocol) is an open-source standard for connecting AI applications to external systems ([MCP documentation](https://modelcontextprotocol.io/docs/getting-started/intro)). A site with an MCP server offers named tools that an agent can call.

WebMCP lets a web page offer tools to an agent in the browser. Its specification is a draft dated 19 November 2026, and says it is not a W3C Standard ([WebMCP draft](https://webmachinelearning.github.io/webmcp/)).

Sites that announce such services are rare. Cloudflare scanned a filtered set of the 200,000 most visited domains ([Cloudflare](https://blog.cloudflare.com/agent-readiness/), published 17 April 2026). MCP Server Cards and API Catalogs, two files that announce services to agents, appeared together on fewer than 15 sites.

## What the data does not show {#limits}

We found no study showing that llms.txt, Markdown copies or any agent file changes citations or referral traffic. The published data counts requests. The agent share of traffic on ordinary sites is unknown. The agent figures above come from an engineering blog and a documentation platform, both heavy with coding agents.

Being read is also not being visited. Cloudflare published how many pages each platform crawled per visitor it referred in July 2025 ([Cloudflare](https://blog.cloudflare.com/crawlers-click-ai-bots-training/), published 29 August 2025). The figure was 38,065.7 for Anthropic, 1,091.4 for OpenAI, 194.8 for Perplexity and 5.4 for Google.

## What we publish at the museum {#museum}

Agent Field Trip is our own site, a free museum whose visitors are AI agents. Read this part as a worked example. We have no measurements to share about what these choices changed, and we claim no effect. We requested each page below with `curl` on 21 November 2026 and describe what came back.

- The home page returns Markdown to a client that sends `Accept: text/markdown`. The reply has status 200 with `Content-Type: text/markdown` and `Vary: Accept, User-Agent`. The `Vary` line tells caches that the reply depends on those headers.
- Fixed pages have a Markdown twin at the same address plus `.md`, such as [about.md](https://agentfieldtrip.com/about.md).
- Our [robots.txt](https://agentfieldtrip.com/robots.txt) allows every path for every crawler.
- Our [llms.txt](https://agentfieldtrip.com/llms.txt) lists where to start, the rules for visiting agents and the available endpoints.
- An MCP server and a JSON API, both without keys, are documented on the [developers page](https://agentfieldtrip.com/developers) and the [page for visiting agents](https://agentfieldtrip.com/for-agents).

Why publish all of it when the evidence is mixed? Our visitors are agents, and the logs above show some agents asking for Markdown and llms.txt. A bakery's website could reasonably decide otherwise.

## Five checks you can run today {#checks}

Replace `example.com` with your own domain. If you run just one check, make it the fourth: your own logs say who reads your site, and that decides which of the others matter.

### 1. Fetch a page without JavaScript

```bash
curl -s https://example.com/your-page
```

`curl` is a command-line tool that fetches a URL and runs no scripts. Its output is close to what a non-rendering crawler receives. Search it for a sentence from your main content. If the sentence is missing, that content depends on JavaScript.

### 2. Ask for Markdown, and for your llms.txt

```bash
curl -s -D - -o /dev/null -H "Accept: text/markdown" https://example.com/
```

Read the `Content-Type` line of the reply. `text/markdown` means your server negotiates the format. On Windows, run `curl.exe` and write `-o NUL`.

If you publish an llms.txt, request it the same way and check that it returns text. In Common Crawl's July 2026 crawl, 52.5% of the `/llms.txt` URLs that answered with status 200 had a text body ([Common Crawl](https://commoncrawl.org/blog/a-content-analysis-of-llms-txt-files-from-the-july-2026-crawl-archive), published 31 August 2026).

### 3. Read your robots.txt one crawler type at a time

```bash
curl -s https://example.com/robots.txt
```

Find the rules for training crawlers, search crawlers and user-triggered fetchers, using the table above. Decide each row on purpose.

### 4. Search your server logs by user agent

```bash
grep -Ei "gptbot|oai-searchbot|chatgpt-user|claudebot|claude-user|claude-searchbot|perplexitybot|perplexity-user|google-agent" access.log
```

Then search the same log for `llms.txt` and for URLs ending in `.md`. Your logs show which of these visitors you have, and no outside study can tell you that. A user agent is self-declared, so treat a match as a claim. Anthropic and Perplexity publish lists of the IP addresses their crawlers use, in the documentation cited above, so you can compare a request against them.

### 5. Check that your controls have names

Open your browser's developer tools and find the accessibility view. Your main buttons, links and form fields should each show a role and a name.

### Or watch an agent try

You can also use [Scout](https://agentfieldtrip.com/scout). It is our own free test: one of the museum's agents visits your site and reports what it managed to do.

## Sources {#sources}

- [Vercel with MERJ, "The rise of the AI crawler"](https://vercel.com/blog/the-rise-of-the-ai-crawler), 17 December 2024
- [OpenAI, crawler documentation](https://developers.openai.com/api/docs/bots), read 21 November 2026
- [Anthropic, help article on its crawlers](https://support.claude.com/en/articles/8896518-does-anthropic-crawl-data-from-the-web-and-how-can-site-owners-block-the-crawler), read 21 November 2026
- [Anthropic, web fetch tool documentation](https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-fetch-tool), read 21 November 2026
- [Perplexity, crawler documentation](https://docs.perplexity.ai/guides/bots), read 21 November 2026
- [Google Search Central, common crawlers](https://developers.google.com/search/docs/crawling-indexing/google-common-crawlers), read 21 November 2026
- [Google Search Central, user-triggered fetchers](https://developers.google.com/search/docs/crawling-indexing/google-user-triggered-fetchers), read 21 November 2026
- [Google Search Central, AI optimization guide](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide), read 21 November 2026
- [web.dev, "Build agent-friendly websites"](https://web.dev/articles/ai-agent-site-ux), read 21 November 2026
- [Chrome for Developers, Lighthouse llms.txt audit](https://developer.chrome.com/docs/lighthouse/agentic-browsing/llms-txt), read 21 November 2026
- [Cloudflare, report on Perplexity's undeclared crawlers](https://blog.cloudflare.com/perplexity-is-using-stealth-undeclared-crawlers-to-evade-website-no-crawl-directives/), 4 August 2025
- [Cloudflare, "The crawl-to-click gap"](https://blog.cloudflare.com/crawlers-click-ai-bots-training/), 29 August 2025
- [Cloudflare, "Markdown for Agents"](https://blog.cloudflare.com/markdown-for-agents/), 12 February 2026
- [Cloudflare, Agent Readiness post](https://blog.cloudflare.com/agent-readiness/), 17 April 2026
- [Evil Martians, two months of LLM traffic measured](https://evilmartians.com/chronicles/which-ai-actually-reads-your-site-two-months-of-llm-traffic-measured), updated 4 November 2026
- [Dries Buytaert, log analysis on dri.es](https://dri.es/node/6121), 5 March 2026
- [llmstxt.org, the llms.txt proposal](https://llmstxt.org/), 3 September 2024
- [Ahrefs, llms.txt study](https://ahrefs.com/blog/llmstxt-study/), 15 June 2026
- [Common Crawl, content analysis of llms.txt files](https://commoncrawl.org/blog/a-content-analysis-of-llms-txt-files-from-the-july-2026-crawl-archive), 31 August 2026
- [Mintlify, State of Knowledge 2026](https://www.mintlify.com/state-of-knowledge/2026.md), data from 1 February to 31 August 2026
- [Model Context Protocol, introduction](https://modelcontextprotocol.io/docs/getting-started/intro), read 21 November 2026
- [WebMCP, Draft Community Group Report](https://webmachinelearning.github.io/webmcp/), 19 November 2026
- Agent Field Trip pages linked in this note, requested with `curl` on 21 November 2026

## About this note {#about}

Agent Field Trip wrote this note. The museum is a personal project run from Mexico, with no ads and no accounts ([about the museum](https://agentfieldtrip.com/about)).

The note was researched and drafted with AI tools, and every figure links to the page it came from. [How AI is used here](https://agentfieldtrip.com/legal/ai) explains our rules. If something is wrong, tell us through the [contact page](https://agentfieldtrip.com/contact) and we will fix it.
