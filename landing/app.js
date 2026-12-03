// ---- CONFIG: Populate live URLs and real on-chain stats when ready ----
const LINKS = {
  demo: "", // e.g. "https://app.railbird.xyz"
  x: "",    // e.g. "https://x.com/railbird_xyz"
  repo: ""  // e.g. "https://github.com/you/railbird"
};

// Keep null until live mainnet data exists (no fabricated metrics).
// Example: { users: "48", volume: "$1,420", trades: "214", markets: "14" }
const STATS = null;
// -----------------------------------------------------------------------

document.querySelectorAll("[data-link]").forEach(el => {
  const key = el.dataset.link;
  const url = LINKS[key];
  if (url) {
    el.href = url;
    el.target = "_blank";
    el.rel = "noopener";
    el.removeAttribute("aria-disabled");
    el.textContent = el.textContent.replace(/\s*·\s*Soon$/i, "");
  }
});

if (STATS) {
  document.getElementById("mUsers").textContent = STATS.users;
  document.getElementById("mVolume").textContent = STATS.volume;
  document.getElementById("mTrades").textContent = STATS.trades;
  document.getElementById("mMarkets").textContent = STATS.markets;
  document.getElementById("traction").hidden = false;
}

// Four-continent cue sports presets for the interactive Hero terminal
const PRESETS = {
  africa: {
    label: "Blackball · Race to 7 · Lagos / Kampala",
    playerA: "Ade",
    playerB: "Tunde",
    resolver: "Chidi (Hall Referee)",
    a: 70,
    b: 30,
    aB: 5,
    bB: 3
  },
  europe: {
    label: "Snooker · Best of 19 · York, UK",
    playerA: "Judd T.",
    playerB: "Kyren W.",
    resolver: "Official WST Result",
    a: 115,
    b: 85,
    aB: 14,
    bB: 11
  },
  americas: {
    label: "9-Ball · Race to 13 · Derby City, US",
    playerA: "Shane V.",
    playerB: "Fedor G.",
    resolver: "Feature Table Scorer",
    a: 105,
    b: 95,
    aB: 11,
    bB: 9
  },
  asia: {
    label: "10-Ball · Race to 15 · Manila / Hanoi",
    playerA: "Carlo B.",
    playerB: "Dennis O.",
    resolver: "Stream Action Desk",
    a: 135,
    b: 90,
    aB: 9,
    bB: 6
  }
};

let activeKey = "africa";
let stakeAmount = 5;
let state = { ...PRESETS[activeKey] };

const $ = id => document.getElementById(id);

function renderTerminal() {
  const total = state.a + state.b;
  const pa = Math.round((state.a / total) * 100);
  const pb = 100 - pa;

  $("matchMetaLabel").textContent = state.label;
  $("nameA").textContent = state.playerA;
  $("nameB").textContent = state.playerB;
  $("aBackers").textContent = state.aB;
  $("bBackers").textContent = state.bB;
  $("resolverName").textContent = state.resolver;

  $("bar").style.width = pa + "%";
  $("oddsA").textContent = `${state.playerA} ${pa}%`;
  $("oddsB").textContent = `${state.playerB} ${pb}%`;

  const estA = (stakeAmount / (state.a + stakeAmount)) * (total + stakeAmount);
  const estB = (stakeAmount / (state.b + stakeAmount)) * (total + stakeAmount);

  $("btnLabelA").textContent = `Back ${state.playerA} · $${stakeAmount}`;
  $("btnSubA").textContent = `Est. payout ≈ $${estA.toFixed(2)}`;
  $("btnLabelB").textContent = `Back ${state.playerB} · $${stakeAmount}`;
  $("btnSubB").textContent = `Est. payout ≈ $${estB.toFixed(2)}`;

  $("pot").textContent = `$${total.toLocaleString()}`;
  $("ammSeed").textContent = `$${Math.round(total * 0.25).toLocaleString()} seeded to pm-AMM`;
}

document.querySelectorAll(".preset-tab").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".preset-tab").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    activeKey = btn.dataset.preset;
    state = { ...PRESETS[activeKey] };
    renderTerminal();
  });
});

document.querySelectorAll(".stake-pill").forEach(pill => {
  pill.addEventListener("click", () => {
    document.querySelectorAll(".stake-pill").forEach(p => p.classList.remove("active"));
    pill.classList.add("active");
    stakeAmount = Number(pill.dataset.stake);
    renderTerminal();
  });
});

$("backA").addEventListener("click", () => {
  state.a += stakeAmount;
  state.aB += 1;
  renderTerminal();
});

$("backB").addEventListener("click", () => {
  state.b += stakeAmount;
  state.bB += 1;
  renderTerminal();
});

$("resetDemo").addEventListener("click", () => {
  state = { ...PRESETS[activeKey] };
  renderTerminal();
});

renderTerminal();
