# miskai-mcp

[![ci](https://github.com/lietuva-mcp/miskai/actions/workflows/ci.yml/badge.svg)](https://github.com/lietuva-mcp/miskai/actions/workflows/ci.yml)

Lithuania's felling permits (leidimai kirsti mišką) for Claude and any MCP client. Ask "what felling permits were
issued for parcel 5380/0003:2?" or "what cutting was allowed on this parcel, and how many hectares?", and it reads the
State Forest Service's (Valstybinė miškų tarnyba) open data on get.data.gov.lt.

Zero dependencies: Node's own `fetch`, and nothing else.

---

## What it can do

| Tool | What it answers |
| --- | --- |
| `miskai_permits_by_parcel` | The felling permits on one cadastral parcel (such as `5380/0003:2`, or `538000030002`): each permit's series and number, its forest enterprise and forest district (girininkija), the territory and territorial unit that issued it, the days it was issued or extended, and the forest quarters and plots it covers, each plot with the kind of cutting, its group and the area in hectares. Up to 100 permits, the dated newest first. |

Names are in Lithuanian, as the service writes them (`Plynas kirtimas`, `Pagrindiniai kirtimai`,
`Kėdainių rajono kontroliuojama teritorija`, `Kauno TP`). Some names reach the open data misread from Windows-1257
(`Kazlø Rûdos miðkø urëdija`); they are answered repaired (`Kazlų Rūdos miškų urėdija`).

What it does not do: find permits by territory or by date, read the live register, or name owners (they are not in
the open data).

---

## Install it

You need Node.js 22 or newer (`node --version`; get it from [nodejs.org](https://nodejs.org)).

**Claude Code**

```sh
claude mcp add miskai -- npx -y @lietuva-mcp/miskai
```

**Claude Desktop**: Settings → Developer → Edit Config, and add:

```json
{
  "mcpServers": {
    "miskai": { "command": "npx", "args": ["-y", "@lietuva-mcp/miskai"] }
  }
}
```

Any other MCP client: run `npx -y @lietuva-mcp/miskai` as a stdio server.

---

## How it treats the API

- **It says who it is.** Every request carries `lietuva-mcp-miskai/<version> (+https://github.com/lietuva-mcp/miskai)`
  as its user agent.
- **It is paced.** At most one request every 250 ms, the first at once. A call whose turn is more than five seconds
  off is refused, not queued. One call is up to five requests, more for a parcel with many permits, and six more
  the first time, to read the dataset's names: a few seconds, longer when the API keeps a request waiting, as it
  does now and then.
- **It takes no for an answer.** The API fails a request with 500, 502 or 504 now and then by itself, so that one
  request is sent once more, in its turn, and no more. A refusal (403, 429, 503, a bot check, anything else) is
  reported and never retried. A redirect is followed only on get.data.gov.lt itself, at most 3 times.
- **It reads what the portal opens to all.** get.data.gov.lt's robots.txt allows every path to every client, and
  data.gov.lt has no terms of use beyond each dataset's licence. Its robots.txt asks crawlers for 5 s between
  requests; this server is no crawler, asks only when a person does, and keeps the 250 ms that
  [lietuva-mcp/jar](https://github.com/lietuva-mcp/jar) found the same API answers well at (at 100 ms it answered
  429).
- **It keeps almost nothing.** The names of measures, territories, units and forest enterprises are read once per
  process; every other answer is asked for afresh. No cookies, no login.

Hosting it for other people? Set `LIETUVA_MCP_OPERATOR` to your name, such as `example.com`, and the user agent says
`operated by example.com`, so the API knows whose many requests come from your address.

---

## The data

[Leidimų kirsti mišką statistika](https://data.gov.lt/datasets/2121/), the State Forest Service's statistics of
felling permits since 2005, published on data.gov.lt under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Every answer carries its attribution in a `source` field:
`Valstybinė miškų tarnyba, Leidimų kirsti mišką statistika (open data, data.gov.lt, CC BY 4.0)`. Pass it on with what
you use.

It is a snapshot, not the live register at [kirtleidimai.amvmt.lt](https://kirtleidimai.amvmt.lt). As of November
2026:

- it last changed on 2024-02-06, which every answer says in `data_updated`;
- a permit has no issue date, validity or expiry of its own; the dataset's only dates, its issue or extension days
  (`prat_data`, "Leidimo išdavimo/pratęsimo data"), are for 824 of its 216,705 permits and notices, all from January
  2022 to January 2023;
- many permits of 2023 list no quarters or plots, and some plots no measure; a few permits name no forest
  enterprise or district, and most plots no part, which the answer gives as `null`;
- notices (pranešimai, 60,829 of the rows) carry no parcel number, so a parcel's answer holds permits only;
- quarter numbers are as the permit wrote them: for nearly all, in the numbering in force until the end of 2022,
  before Lithuania renumbered its forest quarters (VMT's
  [miškų adresyno keitiklis](https://amvmt.lrv.lt/lt/misku-adresyno-keitiklis/) converts them).

---

## Develop

```sh
pnpm install
pnpm test        # node --test, against a fake of the API on 127.0.0.1 serving rows saved from it (fixtures/)
pnpm typecheck
pnpm lint
pnpm build       # dist/main.js, the published bundle
```

Contributing needs Node 24, which runs the TypeScript sources directly.

Not affiliated with Valstybinė miškų tarnyba or data.gov.lt.

## License

The code is MIT. The data it reads is CC BY 4.0, Valstybinė miškų tarnyba's.
