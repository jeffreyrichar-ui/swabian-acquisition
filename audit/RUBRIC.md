# Weekly audit rubric

Score out of 100 for the live site at https://swabian.co. Run by
`node audit/audit.mjs YYYY-MM-DD`, which reads the live site and the week's
search observations in `audit/observations/YYYY-MM-DD.json`, then writes
`audit/history/YYYY-MM-DD.json` and regenerates `audit/SCORECARD.md`.

Keep this rubric, `queries.json` and `questions.json` unchanged from week to
week so the scores stay comparable.

## Technical health, 20

Each line is scored as the share of pages that pass, times the points.

| Check | Points |
|---|---|
| Every sitemap URL returns 200 | 5 |
| Exactly one h1 | 2 |
| Title 10 to 65 characters | 2 |
| Description 70 to 160 characters | 2 |
| Canonical present and pointing at the page itself | 2 |
| JSON-LD present and parses | 2 |
| robots.txt reachable and names the sitemap | 1 |
| Sitemap index reachable | 1 |
| llms.txt reachable and lists every sitemap page | 3 |

## Content, 30

| Check | Points |
|---|---|
| Published Insights articles, 1 point each | 10 |
| Days since the last article: 14 or fewer 8, 30 or fewer 6, 60 or fewer 3, 90 or fewer 1 | 8 |
| Owner question coverage, 12 questions in `questions.json` | 12 |

## Answer engine visibility, 30

Eight fixed web searches in `queries.json`, 3.75 points each. Position 1 to 3
scores in full, 4 to 10 scores two thirds, lower on the page scores one third,
absent scores nothing. Position is the rank of the first swabian.co result.

## Third party mentions, 20

Distinct outside sites that mention Swabian Acquisition of Boise, 2 points
each, capped at 10 sites. Swabian Instruments GmbH, the German region and any
other Jeffrey Richardson do not count. A site counts only when the mention was
seen in a search result or on the page that week.
