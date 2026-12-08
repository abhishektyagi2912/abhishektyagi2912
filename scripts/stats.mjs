// Generates assets/stats.svg and assets/languages.svg from the GitHub GraphQL API.
// Runs in .github/workflows/stats.yml (daily). Style matches assets/banner.svg.
import { writeFileSync, mkdirSync } from "node:fs";

const LOGIN = process.env.GH_LOGIN || "abhishektyagi2912";
const TOKEN = process.env.GITHUB_TOKEN;

const C = { bg: "#f5f4f0", ink: "#111111", muted: "#6b6a65", line: "#e0ded6", accent: "#e8692e" };
const FONT = `-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif`;

async function gql(query, variables) {
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `bearer ${TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (json.errors) throw new Error(JSON.stringify(json.errors));
  return json.data;
}

async function fetchData() {
  if (process.env.MOCK) {
    return {
      stars: 48, commits: 1240, prs: 86, issues: 12, repos: 133, followers: 23, contribYear: 1580,
      langs: [["JavaScript", 4.1e6, "#f1e05a"], ["TypeScript", 2.2e6, "#3178c6"], ["Dart", 1.5e6, "#00B4AB"],
        ["C#", 0.9e6, "#178600"], ["Python", 0.6e6, "#3572A5"], ["HTML", 0.5e6, "#e34c26"], ["CSS", 0.3e6, "#663399"]],
    };
  }
  const head = await gql(
    `query($login:String!){ user(login:$login){
      followers{totalCount}
      pullRequests{totalCount}
      issues{totalCount}
      contributionsCollection{ totalCommitContributions restrictedContributionsCount
        contributionCalendar{ totalContributions } }
    } }`, { login: LOGIN });
  const u = head.user;

  let after = null, stars = 0, repos = 0;
  const langMap = new Map();
  do {
    const d = await gql(
      `query($login:String!,$after:String){ user(login:$login){
        repositories(first:100, after:$after, ownerAffiliations:OWNER, privacy:PUBLIC){
          totalCount pageInfo{hasNextPage endCursor}
          nodes{ isFork stargazerCount
            languages(first:10, orderBy:{field:SIZE, direction:DESC}){ edges{ size node{ name color } } } }
        } } }`, { login: LOGIN, after });
    const r = d.user.repositories;
    repos = r.totalCount;
    for (const n of r.nodes) {
      stars += n.stargazerCount;
      if (n.isFork) continue;
      for (const e of n.languages.edges) {
        const cur = langMap.get(e.node.name) || [e.node.name, 0, e.node.color || C.muted];
        cur[1] += e.size;
        langMap.set(e.node.name, cur);
      }
    }
    after = r.pageInfo.hasNextPage ? r.pageInfo.endCursor : null;
  } while (after);

  const cc = u.contributionsCollection;
  return {
    stars, repos,
    commits: cc.totalCommitContributions + cc.restrictedContributionsCount,
    prs: u.pullRequests.totalCount,
    issues: u.issues.totalCount,
    followers: u.followers.totalCount,
    contribYear: cc.contributionCalendar.totalContributions,
    langs: [...langMap.values()].sort((a, b) => b[1] - a[1]),
  };
}

const fmt = (n) => (n >= 10000 ? (n / 1000).toFixed(1).replace(/\.0$/, "") + "k" : n.toLocaleString("en-US"));
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function statsSvg(d) {
  const W = 495, H = 195;
  const cells = [
    ["Commits (12 mo)", d.commits], ["Pull requests", d.prs], ["Stars earned", d.stars],
    ["Public repos", d.repos], ["Contributions (12 mo)", d.contribYear], ["Followers", d.followers],
  ];
  const colW = (W - 48) / 3;
  const items = cells.map(([label, val], i) => {
    const col = i % 3, row = Math.floor(i / 3);
    const x = 24 + col * colW + colW / 2, y = 70 + row * 70;
    return `<g class="cell" style="animation-delay:${i * 90}ms">
      <text x="${x}" y="${y}" text-anchor="middle" class="num">${fmt(val)}</text>
      <text x="${x}" y="${y + 20}" text-anchor="middle" class="lbl">${esc(label)}</text></g>`;
  }).join("\n");
  const dividers = [1, 2].map((c) => `<line x1="${24 + c * colW}" y1="44" x2="${24 + c * colW}" y2="${H - 18}" stroke="${C.line}"/>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="GitHub stats for ${LOGIN}">
<style>
  text{font-family:${FONT}}
  .num{font-size:26px;font-weight:700;fill:${C.ink}}
  .lbl{font-size:12px;fill:${C.muted}}
  .ttl{font-size:11px;font-weight:700;letter-spacing:2px;fill:${C.ink}}
  .cell{opacity:0;animation:in .6s ease forwards}
  @keyframes in{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
</style>
<rect width="${W}" height="${H}" rx="16" fill="${C.bg}"/>
<circle cx="30" cy="27" r="4" fill="${C.accent}"/>
<text x="42" y="31" class="ttl">GITHUB STATS</text>
${dividers}
${items}
</svg>`;
}

function langSvg(d) {
  const top = d.langs.slice(0, 8);
  const total = top.reduce((s, l) => s + l[1], 0) || 1;
  const W = 1000, barX = 32, barW = W - 64, barY = 62, cols = 4;
  let x = barX;
  const segs = top.map(([name, size, color], i) => {
    const w = (size / total) * barW;
    const r = `<rect x="${x.toFixed(2)}" y="${barY}" width="${Math.max(w - 2, 1).toFixed(2)}" height="12" fill="${color}"/>`;
    x += w;
    return r;
  }).join("");
  const rows = Math.ceil(top.length / cols);
  const legend = top.map(([name, size, color], i) => {
    const cx = barX + (i % cols) * (barW / cols), cy = 112 + Math.floor(i / cols) * 30;
    return `<circle cx="${cx + 5}" cy="${cy - 4}" r="5" fill="${color}"/>
      <text x="${cx + 18}" y="${cy}"><tspan class="nm">${esc(name)}</tspan><tspan class="pc" dx="8">${((size / total) * 100).toFixed(1)}%</tspan></text>`;
  }).join("\n");
  const H = 112 + rows * 30;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Top languages for ${LOGIN}">
<style>
  text{font-family:${FONT}}
  .ttl{font-size:11px;font-weight:700;letter-spacing:2px;fill:${C.ink}}
  .nm{font-size:14px;font-weight:600;fill:${C.ink}}
  .pc{font-size:13px;fill:${C.muted}}
  .bar{animation:grow 1s ease forwards;transform-origin:${barX}px 0;transform:scaleX(0)}
  @keyframes grow{to{transform:scaleX(1)}}
</style>
<rect width="${W}" height="${H}" rx="16" fill="${C.bg}"/>
<circle cx="38" cy="33" r="4" fill="${C.accent}"/>
<text x="50" y="37" class="ttl">TOP LANGUAGES</text>
<clipPath id="r"><rect x="${barX}" y="${barY}" width="${barW}" height="12" rx="6"/></clipPath>
<g clip-path="url(#r)"><g class="bar">${segs}</g></g>
${legend}
</svg>`;
}

const data = await fetchData();
mkdirSync("assets", { recursive: true });
writeFileSync("assets/stats.svg", statsSvg(data));
writeFileSync("assets/languages.svg", langSvg(data));
console.log("Wrote assets/stats.svg and assets/languages.svg", { ...data, langs: data.langs.slice(0, 8).map((l) => l[0]) });
