# Quindici leaderboard API (read-only)

Public scores for [Quindici](https://quindici.io/), the daily 15 puzzle. This is the data behind
[the leaderboard](https://quindici.io/leaderboard/). OpenAPI description:
[openapi.json](https://quindici.io/api/openapi.json).

Base URL: `https://us-central1-quindici-io.cloudfunctions.net/api`

Daily puzzles are numbered: No. 1 was 2026-11-11, and a new one comes out each midnight. A score
runs from 0 to 1000, and tied scores share a rank. No key is needed. Browser requests are only
allowed from quindici.io (CORS), so call it from a server or script.

## GET /daily/{n}/leaderboard

| Query | Values | Default |
| --- | --- | --- |
| `range` | `today` (that daily's scores) or `week` (each player's total over the 7 dailies ending at `n`) | `today` |
| `limit` | rows, 1 to 50 | 10 |
| `distribution` | `0` leaves out `buckets` (`range=today` only) | included |

```
curl 'https://us-central1-quindici-io.cloudfunctions.net/api/daily/33/leaderboard?limit=1'
```

```json
{
  "range": "today", "n": 33, "par": 47,
  "rows": [{ "rank": 1, "handle": "retro_heron", "moves": 135, "hints": 0, "seconds": 38.929, "score": 111, "you": false }],
  "you": null, "total": 1,
  "buckets": [0, 1, 0, 0, 0, 0, 0, 0, 0, 0]
}
```

- `par`: moves in the shortest known solution.
- `total`: players who finished that daily.
- `buckets`: player counts in ten score bands, 0–99 up to 900–1000.
- With `range=week`, rows have `score` (the sum) and `days` (dailies played) instead of moves,
  hints and seconds, and the response has `from`, the week's first daily.

Errors are JSON `{ "error": "..." }`: 404 for a daily that doesn't exist, 403 for one that isn't out yet.
