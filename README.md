# OAuth path

Helps developers understand, before they build, how hard it is to get an OAuth app ready for their agent's users. Each guide answers: where do I start, what do I do next, how long will it take, what might block approval, and where does an agent help versus where I must act.

**How to use it**
1. **Search** for an app. If it is in the library, you get a reviewed guide. If not, the agent researches the provider's public docs live and saves the result.
2. **Answer a few questions** about your setup: who will connect, whether you store provider data, and what access you need. The difficulty, review outlook and warnings update to match your answers.
3. **Follow the checklist.** It shows who does each step, what is next, and what to do if you get blocked. Progress is saved in your browser.
4. **Share** the guide with **Copy as Markdown** or **Copy link**.

## Run it

Needs Node 18+. No dependencies, no build.

```bash
export ANTHROPIC_API_KEY=...      # never commit this; .env is git-ignored
node server.js                    # open http://localhost:3000
```

Optional environment variables: `MODEL` (default `claude-sonnet-4-6`), `PORT`, `ANTHROPIC_BASE_URL`.

Without a key the library, questions, checklists and saved guides all work. Only new-app research is switched off, and the page says so.

Tests (no key or network needed; they use a mock Anthropic API):

```bash
npm test
```

Docker: `docker build -t oauth-path . && docker run -e ANTHROPIC_API_KEY=... -p 3000:3000 oauth-path`

## Structure

| Path | What it is |
| --- | --- |
| `data/library.json` | Reviewed guides: path, time, approval outlook, app-specific questions, evidence |
| `data/questions.json` | Shared questions asked for every app (audience, data storage, access) |
| `public/engine.js` | Applies answers to a guide. Shared by the page and the tests |
| `public/index.html` | The single-page app: search, questions, readiness panel, checklist |
| `lib/guides.js` | Search (aliases, URLs, typos), library and saved-guide storage |
| `lib/research.js` | Live research: agent searches provider docs, returns a JSON guide |
| `server.js` | HTTP API and static page. Zero dependencies |
| `test/` | Engine, search, storage and server tests |

## Library

| App | Why it is in the library | Review outlook |
| --- | --- | --- |
| GitHub | Self-serve; the trap is redirect-URI and org SAML access | None found |
| Slack | Easy to build; distribution to other companies is throttled | Maybe, likely if distributed |
| Google (Gmail) | Restricted scopes: verification and an annual security assessment | Likely with restricted scopes |
| LinkedIn | Gated by use case: Community Management vetting | Likely for company pages |
| Microsoft Entra ID | Self-serve for your own tenant; other tenants need multi-tenant setup and admin consent | Maybe, likely with admin-only permissions |
| Notion | Internal is quick; public integrations need a security review before listing | Maybe, likely if public |

**Salesforce was attempted and left out.** Its help pages are JavaScript-rendered and could not be read, so no claim about it has been sourced. It can be added once checked.

## Key decisions

1. **The question is "how long until I can launch, and what blocks me", not "how do I click through the console".** Every guide leads with difficulty, your time, the provider wait and the likely blocker, then the path where each step is owned by You, Agent or Provider.
2. **Questions change the guidance, not just the wording.** Each answer has explicit effects (difficulty, review outlook, warnings, blockers). Effects are declared in data and applied by one tested function, so a reviewer can read exactly why a warning appeared. Warnings that come from your answers are labelled "for you".
3. **Review outlook only goes up.** Answers can make a review more likely, never less. A guide cannot promise a launch date it cannot verify.
4. **Search is alias-aware and typo-tolerant, not a vector database.** With about 100 guides, embeddings add an API call and a dependency for no real gain. Plain alias and similarity search is faster and easier to explain. A vector index is the next step if the library grows into the thousands.
5. **Library first, agent second.** A known app never triggers a research call. Reviewed guides stay authoritative.
6. **Evidence is tagged by code, not by the model.** A source is marked "Found by agent search" only if its URL was actually returned by the search tool during that request. Anything else is "Unverified". A test checks that an invented URL is rejected.
7. **Generated guides are saved and shareable by link.** Without storage the agent's work disappears on refresh and cannot be shared.

## Corrections made after checking sources

- **GitHub:** the earlier version said OAuth apps accept one callback URL. The docs say up to 10. Corrected.
- **GitHub:** added that from 5 January 2027, new OAuth apps only get expiring user tokens.
- **Google:** the "about 6 weeks" figure comes from a table in Google's FAQ that is garbled in the source. Labelled as an estimate.
- **Microsoft:** the consent-settings page returned 404 when checked, so that claim is marked unverified. Redirect-URI rules were not found on the pages read, so they are also marked unverified.
- **Notion:** token lifetime and rate limits were not confirmed, and are marked unverified.
- **Slack:** the Marketplace listing threshold was wrong. Current docs say 10 active workspaces, not 5. The review timeline is now stated (up to 10 business days preliminary, up to 10 weeks functional for new submissions). Two Slack pages disagree on the install date for the rate-limit change, so the guide now tells you to check your own install date.
- **LinkedIn:** all six claims checked against Microsoft's pages and hold. Microsoft gives no approval timeline for Community Management, so that is stated as not stated.

## What was verified

- **Read in provider docs (7 Dec 2026):** GitHub registration, callback limit, token change date. Microsoft quickstart, multi-tenant conversion, publisher verification. Notion authorization, public integrations, listing review. Google's restricted-scope verification page.
- **Tested in this build:** 27 automated tests (engine logic, search, storage, server with a mock Anthropic API). In the browser: search, the not-found path, checklist persistence, and answers updating the readiness panel with no console errors.
- **Not tested:** live generation against the real Anthropic API, because no API key was available in the build environment. Run one live search yourself before relying on it.

## Limitations

- **Live research is built and tested, but not run against the real API here.** Its tests use a mock Anthropic server. It needs an `ANTHROPIC_API_KEY` to run. Without one, the app shows live research as off.
- **Five guides were prepared by hand, not by the live agent:** `spotify-web-api`, `dropbox-api`, `hubspot-app`, `zoom-app` and `atlassian-jira` in `data/generated/`. They were written from official docs pages named in their evidence, and each guide's `preparedNote` says so. Discord was not included, because its verification page returned HTTP 403.
- **No setup attempts have been run.** The guides are based on documentation only. Nothing here has been tried in a real provider console, so the time estimates are the docs' own statements, not measured times.

- **Nothing was tested in a live provider console.** No accounts were created and no OAuth flow was run. Retrieving a page is not verifying it.
- **Six library apps.** Adding one is a JSON entry plus a source check. Each needs its own verification.
- **Verification was done by reading documentation pages with agents.** Each page was read once, on 7 Dec 2026. Provider pages change, so re-check before relying on a date.
- **Live research depends on what the model finds.** Thin or outdated docs give thin guides. The page labels this.
- **Questions are general.** They cover the common cases, not every provider's rules. Some answers only add warnings; they don't change the stage order.
- **Opening `public/index.html` as a file does not work.** The page needs the server.
- **Rate limit** is in memory: 5 research requests per minute per IP, reset on restart.
- **Saved guides** are JSON files on the server's disk. Fine for a demo; not for multi-instance hosting.
- **Not built:** safe probes that turn "found" into "tested" (for example, checking an authorize endpoint's error shape), per-user accounts, and automatic refresh of library guides when providers change their rules.
