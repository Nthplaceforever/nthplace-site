// What /try/flow adds to a famous-event map to make it a working system that
// runs in time: the structure inside each point, the timeline, how much data
// is on each pipe at each moment, and the crowd of machines.
//
// Two kinds of detail, kept apart everywhere:
//
//   sourced      Taken from the map's own sources (the reports cited in the map
//                file, which body/Assets/Resources/Flows holds and
//                docs/delta-flow.md describes). Each one names a source id of
//                its map. Numbers used here are only the ones the map's checked
//                text already gives: 04:09 and 05:27 UTC, 8.5 million devices,
//                20 and 21 inputs, about 99 percent after ten days; 212 orders,
//                97 emails, eight servers, 154 stocks (80 bought, 74 sold),
//                about 45 minutes, over 4 million trades, $460 million.
//   illustrative Plausible stand-in structure that no source describes: the
//                components, files and functions inside a part, the layout of
//                the crowd, the order in which machines fall, how fast each
//                pipe runs. Never named after a real function, person or count.
//                Shown as hollow outlines and thin traces, and said so when picked.
//
// Particle volumes are representative everywhere: one particle is not one
// message. Where a count is real (97 emails, 212 orders) the particles are
// one each, and the page says so.
//
// Times are minutes from the map's epoch (midnight of the day it happened).

const MIN = 60000;
const DAY = 1440;
const clock = (epoch) => (y, mo, d, h = 0, mi = 0) => (Date.UTC(y, mo - 1, d, h, mi) - epoch) / MIN;
const steady = (v) => [[-1e9, v], [1e9, v]];
const range = (n, f) => Array.from({ length: n }, (_, i) => f(i));

// ---------- CrowdStrike, 19 July 2024 ----------

const CS_EPOCH = Date.UTC(2024, 6, 19);
const cs = clock(CS_EPOCH);
const FEB28 = cs(2024, 2, 28), MAR5 = cs(2024, 3, 5), APR24 = cs(2024, 4, 24);
const T0409 = cs(2024, 7, 19, 4, 9), T0527 = cs(2024, 7, 19, 5, 27);
const JUL21 = cs(2024, 7, 21), JUL25 = cs(2024, 7, 25), JUL29 = cs(2024, 7, 29), AUG19 = cs(2024, 8, 19);
const BAD = [[T0409 + 1, 0], [T0409 + 2, 1], [T0527 + 10, 0.95], [JUL21, 0.35], [JUL29, 0]];
const DOWN = [[T0409 + 5, 0], [T0409 + 22, 1], [JUL21, 0.6], [JUL29, 0]];

const crowdstrike = {
  epoch: CS_EPOCH,
  zone: "UTC",
  start: cs(2024, 7, 19, 3, 58),
  segments: [
    { from: FEB28 - 2 * DAY, to: cs(2024, 7, 19, 3, 50), w: 0.16, grain: "day", label: "February to July 2024, months pass quickly here" },
    { to: cs(2024, 7, 19, 5, 50), w: 0.54, grain: "minute", label: "19 July, minute by minute" },
    { to: JUL29 + DAY, w: 0.19, grain: "hour", label: "The ten days after, sped up" },
    { to: AUG19 + DAY, w: 0.11, grain: "day", label: "The changes that followed" },
  ],
  ticks: [
    { t: FEB28, label: "28 Feb" }, { t: MAR5, label: "" }, { t: APR24, label: "24 Apr" },
    { t: T0409, label: "04:09" }, { t: T0527, label: "05:27" }, { t: JUL29, label: "29 Jul" }, { t: AUG19, label: "19 Aug" },
  ],
  // Where on the timeline each step of the map's story sits. Steps the
  // sources give no time for sit where they fall in the story.
  stepAt: [FEB28, FEB28 + DAY, MAR5, T0409, T0409 + 3, T0409 + 7, T0409 + 12, T0409 + 35, T0527, JUL25],

  districts: {
    defs: { ill: { names: ["Entry", "Field"], n: [5, 5] } },
    ccs: { ill: { names: ["Component", "File", "Function"], n: [5, 4, 5] } },
    release: { ill: { names: ["Component", "File", "Function"], n: [6, 5, 6] }, size: 1.15 },
    validator: {
      sub: { layout: "row", cite: "rca", items: range(21, (i) => ({ label: `Expected input ${i + 1}`, kind: "slot", note: "The Content Validator was made from the definitions file, which said rules of this kind get 21 inputs. So it expected 21, and a rule that looked at the 21st passed." })) },
      ill: { names: ["Component", "File", "Function"], n: [3, 4, 5] },
    },
    channel: {
      sub: {
        layout: "arc", cite: "rca", items: [
          { label: "New rule, 19 Jul", kind: "step", note: "One of the two rules of the new kind released on 19 July 2024." },
          { label: "New rule: matches input 21", kind: "fault", note: "The other rule released on 19 July 2024. For the first time, a rule matched on the 21st input; the earlier ones said 'anything' there, so the 21st was never read." },
          { label: "C-00000291*.sys", kind: "store", cite: "tech", note: "Where the file is kept on a PC: C:\\Windows\\System32\\drivers\\CrowdStrike, as C-00000291 followed by more digits. It is data, not a program, although its name ends in .sys." },
        ],
      },
      ill: { names: ["Earlier rule"], n: [4] },
      illNote: "Stands for the earlier rules of this kind, sent from March to April 2024. How many there were is not shown here.",
    },
    pipe: {
      sub: { layout: "arc", cite: "rca", items: [{ label: "csagent.sys", kind: "step", note: "The sensor's driver. Windows tells it each time a program opens a named pipe." }] },
      ill: { names: ["Windows component", "File", "Function"], n: [4, 3, 5] },
    },
    ipc: {
      sub: {
        layout: "row", cite: "rca",
        items: range(20, (i) => ({ label: `Input ${i + 1}`, kind: "slot", note: "One of the 20 inputs the IPC Template Type builds for each named-pipe event, for the rules to match against." })),
        ghost: { label: "Input 21: past the end", kind: "fault", note: "There is no 21st input: the list holds 20. The new rule asked for one anyway, and the Interpreter read whatever lay past the end of the list in memory." },
      },
      ill: { names: ["Component", "File", "Function"], n: [2, 3, 5] },
    },
    interp: { ill: { names: ["Component", "File", "Function"], n: [6, 5, 7] }, size: 1.2 },
    detect: { ill: { names: ["Kind of record"], n: [6] } },
    fix: {
      sub: {
        layout: "row", cite: "mskb", spacing: 0.75, items: [
          { label: "Safe Mode or recovery", kind: "step", note: "Start the PC in Safe Mode or the Windows Recovery Environment." },
          { label: "BitLocker recovery key", kind: "check", note: "Type the disk's BitLocker recovery key, if the disk is encrypted." },
          { label: "Delete C-00000291*.sys", kind: "step", note: "Delete the files named C-00000291*.sys in the CrowdStrike folder." },
          { label: "Restart", kind: "outcome", note: "Restart the PC. One PC at a time, often by someone standing at it." },
        ],
      },
    },
    crash: { sub: { layout: "arc", cite: "rca", items: [{ label: "PAGE_FAULT_IN_NONPAGED_AREA, 0x50", kind: "fault", note: "The blue screen Windows showed: code 0x50." }] } },
    airlines: {
      sub: {
        layout: "arc", cite: "aj", items: [
          { label: "Delta", kind: "outcome", note: "Grounded on the Friday morning." },
          { label: "Delta: about 7,000 cancellations", kind: "outcome", cite: "delta8k", note: "Delta later said in an SEC filing (Form 8-K, 8 Aug 2024) that the outage caused approximately 7,000 flight cancellations over five days." },
          { label: "United", kind: "outcome", note: "Grounded on the Friday morning." },
          { label: "American Airlines", kind: "outcome", note: "Grounded on the Friday morning." },
          { label: "Airports, Sydney to Amsterdam", kind: "outcome", note: "Airports from Sydney to Amsterdam were disrupted." },
        ],
      },
    },
    banks: {
      sub: {
        layout: "arc", cite: "aj", items: [
          { label: "Commonwealth Bank", kind: "outcome", note: "Customers in Australia could not move money." },
          { label: "Capitec", kind: "outcome", note: "Disrupted, in South Africa." },
          { label: "Absa", kind: "outcome", note: "Disrupted, in South Africa." },
        ],
      },
    },
    broadcasters: {
      sub: {
        layout: "arc", cite: "aj", items: [
          { label: "Sky News", kind: "outcome", note: "Went off air in Britain." },
          { label: "ABC", kind: "outcome", note: "Affected, in Australia." },
          { label: "Network Ten", kind: "outcome", note: "Affected, in Australia." },
        ],
      },
    },
    health: { sub: { layout: "arc", cite: "aj", items: [{ label: "Booking systems, Britain", kind: "outcome", note: "Booking systems used by doctors in Britain were offline." }] } },
  },

  // The crowd: the 8.5 million devices, one dot for about a thousand. The
  // window (04:09 to 05:27 UTC), the total and the ~99 percent after ten days
  // are sourced; where a dot sits, and when it falls and comes back, are not.
  crowd: {
    district: "machines", count: 8500, per: 1000,
    apex: [0, 10.5], spread: 86, radius: [2.6, 29],
    fall: (u) => T0409 + 0.8 + 79 * Math.pow(u, 1.45),
    back: (v, late) => late ? JUL29 + v * (AUG19 - JUL29) : T0527 + 12 + (JUL29 - T0527 - 12) * Math.pow(v, 1.9),
    lateShare: 0.01,
    download: { from: "channel", minutes: 1.6 },
    repair: { from: "fix", minutes: 240, notBefore: T0527 },
    note: "One dot stands for about 1,000 of the 8.5 million Windows devices Microsoft estimated were hit. Where a dot sits, and when it falls and comes back, are illustrative: the sources give the window, 04:09 to 05:27 UTC, the total, and about 99 percent of sensors back ten days later, not the order.",
  },

  loads: {
    "defs>release": [[FEB28 - DAY, 0.06], [FEB28, 1], [FEB28 + 4 * DAY, 0.1]],
    "defs>validator": steady(0.14),
    "engineers>ccs": [[T0409 - 16, 0.3], [T0409 - 6, 0.95], [T0409 + 1, 0.95], [T0409 + 10, 0.3]],
    "ccs>validator": [[T0409 - 12, 0.3], [T0409 - 4, 0.95], [T0409 + 2, 0.95], [T0409 + 11, 0.3]],
    "validator>channel": [[T0409 - 8, 0.3], [T0409 - 1, 0.95], [T0409 + 3, 0.95], [T0409 + 12, 0.3]],
    "revert>channel": [[T0527 - 1, 0], [T0527, 1], [T0527 + 8, 1], [T0527 + 16, 0]],
    "release>ipc": [[FEB28 - DAY, 0], [FEB28, 0.9], [FEB28 + 12 * DAY, 0.15]],
    "channel>interp": [[T0409 - 1, 0.2], [T0409, 1], [T0527, 1], [T0527 + 3, 0.25]],
    "pipe>ipc": [[T0409 + 4, 0.8], [T0409 + 30, 0.3], [JUL21, 0.45], [JUL29, 0.8]],
    "ipc>interp": [[T0409 + 4, 0.8], [T0409 + 30, 0.3], [JUL21, 0.45], [JUL29, 0.8]],
    "interp>detect": [[T0409 + 2, 0.65], [T0409 + 18, 0.04], [JUL21, 0.3], [JUL29, 0.65]],
    "interp>read21": BAD,
    "read21>crash": BAD.map(([t, v]) => [t + 0.5, v]),
    "crash>loop": BAD.map(([t, v]) => [t + 1.5, v]),
    "crash>machines": BAD.map(([t, v]) => [t + 1, v]),
    "fix>loop": [[T0527, 0], [T0527 + 60, 0.5], [JUL21, 1], [JUL29, 0.2], [AUG19, 0]],
    "machines>airlines": DOWN, "machines>banks": DOWN, "machines>broadcasters": DOWN, "machines>health": DOWN,
  },
  // How much of each point is on fire. It spreads outward through the
  // point's own parts a little at a time (illustrative).
  heat: {
    validator: [[T0409 - 2, 0], [T0409 - 1, 0.5], [T0409 + 3, 0.5], [T0409 + 9, 0]],
    channel: [[T0409 - 0.5, 0], [T0409, 1], [T0527, 1], [T0527 + 2, 0]],
    interp: BAD, read21: BAD, ipc: BAD.map(([t, v]) => [t, v * 0.4]),
    crash: BAD.map(([t, v]) => [t + 1, v]),
    loop: [[T0409 + 4, 0], [T0409 + 7, 1], [JUL21, 0.8], [JUL29, 0]],
    machines: DOWN, airlines: DOWN, banks: DOWN, broadcasters: DOWN, health: DOWN,
  },

  readout(t, crowd) {
    const lines = [];
    let phase;
    if (t < MAR5) phase = "Sensor 7.11 rolls out in stages, with the IPC Template Type built in.";
    else if (t < T0409) phase = "New rules go out many times a day. The IPC rules behave: none looks at input 21.";
    else if (t < T0527) phase = "Channel File 291, with the new rule, goes out to every online Windows PC running sensor 7.11 or later.";
    else if (t < JUL25) phase = "The good file is back since 05:27 UTC. PCs stuck restarting are fixed by hand, one at a time.";
    else if (t < JUL29) phase = "CrowdStrike starts changing how rules are built, checked and sent.";
    else phase = "Ten days after, about 99 percent of sensors are back online (CrowdStrike).";
    lines.push(phase);
    if (crowd && t >= T0409) lines.push(`Dots fallen: ${crowd.fallen.toLocaleString("en")} of 8,500 · back: ${crowd.back.toLocaleString("en")}. One dot is about 1,000 devices; which falls when is illustrative.`);
    return lines;
  },
};

// ---------- Knight Capital, 1 August 2012 (times are New York time) ----------

const KN_EPOCH = Date.UTC(2012, 7, 1);
const kn = clock(KN_EPOCH);
const Y2003 = kn(2003, 1, 1), Y2005 = kn(2005, 1, 1), JUL27 = kn(2012, 7, 27);
const E801 = kn(2012, 8, 1, 8, 1), OPEN = kn(2012, 8, 1, 9, 30), END = OPEN + 45;
const ROLL = OPEN + 22;            // the SEC order gives no time for the rollback: placed here only to show it
const AUG6 = kn(2012, 8, 6), JUL2013 = kn(2013, 7, 1);
const RUN = (a = 0.3, b = 1) => [[OPEN + a, 0], [OPEN + a + 0.5, b], [END, b], [END + 1.5, 0]];

const knight = {
  epoch: KN_EPOCH,
  zone: "New York time",
  start: kn(2012, 8, 1, 9, 26),
  open: OPEN, end: END, roll: ROLL,
  segments: [
    { from: Y2003 - 30 * DAY, to: kn(2012, 7, 26), w: 0.11, grain: "year", label: "2003 to 2012, years pass quickly here" },
    { to: kn(2012, 8, 1, 7, 55), w: 0.07, grain: "day", label: "The last days of July 2012" },
    { to: OPEN - 1, w: 0.14, grain: "minute", label: "1 August, before the market opens" },
    { to: END + 3, w: 0.52, grain: "open", label: "The 45 minutes, a minute a second" },
    { to: JUL2013 + DAY, w: 0.16, grain: "day", label: "Afterwards" },
  ],
  ticks: [
    { t: Y2003, label: "2003" }, { t: Y2005, label: "2005" }, { t: JUL27, label: "27 Jul" }, { t: E801, label: "8:01" },
    { t: OPEN, label: "9:30" }, { t: END, label: "+45 min" }, { t: AUG6, label: "6 Aug" }, { t: JUL2013, label: "Jul 2013" },
  ],
  stepAt: [Y2003, Y2005, JUL27, E801, OPEN, OPEN + 6, ROLL, OPEN + 44, AUG6],

  districts: {
    rlp: { ill: { names: ["Component", "File", "Function"], n: [3, 3, 4] } },
    upstream: { ill: { names: ["Component", "File", "Function"], n: [5, 4, 5] }, size: 1.1 },
    brokers: { ill: { names: ["Broker"], n: [9] }, illNote: "Stands for the broker-dealers whose customers' orders came to Knight. Which brokers, and how many, is not shown here." },
    smars7: {
      sub: { layout: "row", cite: "sec", spacing: 0.62, items: range(7, (i) => ({ label: `Server ${i + 1} of 7`, kind: "step", note: "One of the seven SMARS servers that got the new code. Seven is the SEC's count; the numbers are only to tell them apart." })) },
      ill: { names: ["Component", "File", "Function"], n: [4, 4, 5] }, size: 1.2,
    },
    server8: { ill: { names: ["Component", "File", "Function"], n: [4, 4, 5] } },
    powerpeg: { ill: { names: ["Part", "Function"], n: [3, 5] }, illNote: "Stands for the parts of the Power Peg code. The SEC order does not describe them, or say what Power Peg was for." },
    pmon: { ill: { names: ["Component", "File", "Function"], n: [3, 3, 4] } },
    account33: { sub: { layout: "arc", cite: "sec", items: [{ label: "Limit: $2 million", kind: "check", note: "The account's limit. It was not connected to anything that could stop orders." }] } },
    market: {
      sub: { layout: "field", cite: "sec", items: [] },        // the 154 stocks, made below
      ill: { names: ["Trading venue"], n: [8] },
      illNote: "Stands for the exchanges and other places where the child orders were filled. Which, and how many, is not shown here.",
      size: 1.2,
    },
    positions: {
      sub: {
        layout: "arc", cite: "sec", items: [
          { label: "Bought: about $3.5 billion", kind: "store", note: "About $3.5 billion of 80 stocks Knight had not meant to buy." },
          { label: "Sold: about $3.15 billion", kind: "store", note: "About $3.15 billion of 74 stocks Knight had not meant to sell." },
        ],
      },
    },
    loss: {
      sub: {
        layout: "arc", cite: "sec", items: [
          { label: "SEC: over $460 million", kind: "outcome", note: "The SEC's figure for the loss." },
          { label: "Knight, 2 Aug: about $440 million", kind: "outcome", cite: "pr1", note: "Knight's own figure the next day, before tax. The SEC order does not explain the difference." },
        ],
      },
    },
    rescue: {
      sub: {
        layout: "arc", cite: "pr2", items: [
          { label: "$400 million, 6 Aug 2012", kind: "outcome", note: "Put in by a group of investors to keep the firm going." },
          { label: "KCG Holdings, 1 Jul 2013", kind: "outcome", cite: "sec", note: "Knight's parent combined with GETCO to form KCG Holdings." },
          { label: "SEC settlement: $12 million", kind: "outcome", cite: "secpr", note: "In October 2013 the firm agreed to pay $12 million, in what the SEC called its first enforcement action under the market access rule." },
        ],
      },
    },
  },

  // The 154 stocks (SEC): 80 bought, 74 sold; in 75 Knight moved the price by
  // more than 5 percent, in 37 of those by more than 10. Which dot is which is not shown.
  stocks: { district: "market", bought: 80, sold: 74, over5: 75, over10: 37 },

  events(api) {
    const out = [];
    const r = api.rng;
    // 97 emails, one particle each; when each came is illustrative.
    const emails = range(97, () => E801 + r() * (OPEN - E801 - 2)).sort((a, b) => a - b);
    for (const t of emails) out.push({ from: api.pos("emails"), to: api.pos("staff"), t0: t, t1: t + 4, colour: [1, 0.86, 0.55], size: 1.4, kind: "email" });
    // 212 orders, one particle each: to Knight before the open, to a server at the open.
    const servers = [...range(7, (i) => api.pos("smars7~s" + i)), api.pos("server8")];
    for (let i = 0; i < 212; i++) {
      const t = OPEN - 58 + r() * 56;
      out.push({ from: api.pos("brokers"), to: api.pos("upstream"), t0: t, t1: t + 3, colour: [0.85, 0.93, 1], size: 1.3, kind: "order" });
      const s = servers[Math.floor(r() * 8)], t2 = OPEN + r() * 0.8;
      out.push({ from: api.pos("upstream"), to: s, t0: t2, t1: t2 + 0.7, colour: [0.85, 0.93, 1], size: 1.3, kind: "order" });
    }
    // Child orders: 12,000 particles for over 4 million trades (about 333 each).
    // One server until the rollback, then all eight; the pace is illustrative.
    const stocks = api.stocks();
    const N = 12000;
    for (let i = 0; i < N; i++) {
      const u = r();
      const t = u < 0.28 ? OPEN + (u / 0.28) * (ROLL - OPEN) : ROLL + ((u - 0.28) / 0.72) * (END - ROLL);
      const from = t < ROLL ? api.pos("server8") : servers[Math.floor(r() * 8)];
      const to = stocks[Math.floor(r() * stocks.length)];
      out.push({ from, via: api.pos("powerpeg"), to, t0: t, t1: t + 0.55, colour: [1, 0.45, 0.32], size: 1, kind: "child" });
      if (i % 9 === 0) out.push({ from: to, to: api.pos("account33"), t0: t + 0.6, t1: t + 1.4, colour: [1, 0.7, 0.45], size: 0.9, kind: "fill" });
    }
    out.sort((a, b) => a.t0 - b.t0);
    return out;
  },

  loads: {
    "brokers>upstream": steady(0.3),
    "upstream>smars7": steady(0.3),
    "upstream>server8": steady(0.22),
    "rlp>smars7": [[JUL27 - 1, 0], [JUL27, 1], [kn(2012, 7, 31), 1], [kn(2012, 8, 1), 0]],
    "emails>staff": [[E801 - 1, 0], [E801, 0.2], [OPEN, 0.2], [OPEN + 1, 0]],
    "server8>powerpeg": RUN(0.3),
    "counter>powerpeg": [[Y2005, 0], [Y2005 + 1, 0.12], [END, 0.12], [END + 2, 0]],
    "staff>rollback": [[ROLL - 2, 0], [ROLL - 1, 1], [ROLL + 3, 1], [ROLL + 5, 0]],
    "rollback>smars7": [[ROLL - 1, 0], [ROLL, 1], [ROLL + 4, 1], [ROLL + 6, 0]],
    "smars7>powerpeg": [[ROLL, 0], [ROLL + 0.5, 1], [END, 1], [END + 1.5, 0]],
    "powerpeg>market": [[OPEN + 0.3, 0], [OPEN + 0.8, 0.7], [ROLL, 0.7], [ROLL + 1, 1], [END, 1], [END + 1.5, 0]],
    "market>account33": RUN(1),
    "account33>pmon": [[OPEN + 2, 0], [OPEN + 5, 0.5], [END, 0.5], [END + 10, 0.15]],
    "pmon>staff": [[OPEN + 8, 0], [OPEN + 13, 0.3], [END + 5, 0.3], [END + 10, 0]],
    "account33>positions": [[OPEN + 4, 0], [END, 1], [END + 120, 0.4], [AUG6, 0]],
    "positions>loss": [[END, 0], [END + 60, 1], [AUG6, 0.3], [AUG6 + DAY, 0]],
    "loss>rescue": [[AUG6 - DAY, 0], [AUG6, 1], [AUG6 + 6 * DAY, 0.2], [JUL2013, 0.2], [JUL2013 + DAY, 0]],
  },
  heat: {
    powerpeg: [[Y2003, 0], [Y2005, 0.18], [OPEN, 0.18], [OPEN + 0.5, 1], [END, 1], [END + 2, 0.15]],
    counter: [[Y2005 - 1, 0], [Y2005, 0.35], [END + 2, 0.35], [AUG6, 0]],
    server8: [[JUL27 + 2 * DAY, 0], [JUL27 + 3 * DAY, 0.25], [OPEN, 0.25], [OPEN + 0.5, 0.9], [END, 0.9], [END + 2, 0]],
    smars7: [[ROLL, 0], [ROLL + 1, 0.85], [END, 0.85], [END + 2, 0]],
    rollback: [[ROLL - 1, 0], [ROLL, 1], [END, 1], [END + 5, 0]],
    market: RUN(0.5, 0.9), account33: RUN(1.5),
    positions: [[OPEN + 5, 0], [END, 1], [AUG6, 0.5], [JUL2013, 0]],
    loss: [[END, 0], [END + 30, 1], [JUL2013, 0.4]],
  },

  readout(t, _crowd, events) {
    const lines = [];
    if (t < JUL27) lines.push(t < Y2005 ? "Knight stops using Power Peg in 2003 but leaves it on the live servers, still able to run." : "In 2005 the piece that counts filled shares moves; Power Peg is not tested again.");
    else if (t < E801) lines.push("The new RLP code is copied to the servers in stages. One of the eight is missed.");
    else if (t < OPEN) lines.push(`Automatic emails saying 'Power Peg disabled': ${events.count("email", t)} of 97 so far. Nobody acts on them. The count is the SEC's; when each came is illustrative.`);
    else if (t <= END + 3) {
      const done = events.share("child", t);
      lines.push(t < ROLL
        ? "Only the 8th server runs Power Peg. Child orders go out one after another, and nothing tells it to stop."
        : "The new code has been taken off the other seven, so all eight now run Power Peg. The SEC order gives no time for the rollback; it is put here only to show its effect.");
      const trades = done * 4;
      lines.push(`Trades so far: about ${trades < 1 ? Math.round(trades * 1000) + " thousand" : trades.toFixed(1) + " million"} of over 4 million; shares: about ${Math.round(done * 397)} million of more than 397 million. Totals are the SEC's; the pace is illustrative. One particle is about 333 trades.`);
    } else lines.push("Over 4 million trades in 154 stocks, more than 397 million shares, a loss of over $460 million (SEC).");
    return lines;
  },
};

export const STORIES = { "crowdstrike-2024": crowdstrike, "knight-2012": knight };
