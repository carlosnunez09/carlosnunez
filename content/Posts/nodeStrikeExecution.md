---
title: "NodeStrike Execution"
date: 2026-10-04
description: "How a custom UDP server compares with Godot ENet in a 300-client NodeStrike benchmark, with the final paper and results."
showToc: true
TocOpen: false
draft: false
hidemeta: false
comments: false
author: "Carlos Nunez"
searchHidden: false
disableShare: true
mermaid: true
---
> **Update (December 2026):** The final paper is done. Jump to [Final Results](#final-results) or download the [full paper](/papers/NodeStrike_Custom_UDP_vs_Godot_ENet.pdf).

In this post I'll walk through how NodeStrike uses a custom UDP implementation to power online multiplayer in Godot—and why that matters.

## Implementations Using ENet

Godot ships with its own high-level networking layer built on ENet. It covers sync data, RPCs, and connection management out of the box. Because it's engine-native, running a server means you need a headless Godot executable—which adds overhead even when graphics and audio are stripped.

### Peer-to-Peer (ENet — Godot)

{{< rawhtml >}}
<figure class="article-figure">
<div class="mermaid">
flowchart LR
    subgraph PeerA["Peer A (Godot)"]
        A1["ENetMultiplayerPeer"]
        A2["Game Logic"]
    end
    subgraph PeerB["Peer B (Godot)"]
        B1["ENetMultiplayerPeer"]
        B2["Game Logic"]
    end
    A1 -- "ENet: connect to B IP:port" --> B1
    B1 -- "ENet: connect to A IP:port" --> A1
    A2 -- "send input/state" --> A1
    B2 -- "send input/state" --> B1
    A1 -- "receive remote state" --> A2
    B1 -- "receive remote state" --> B2

    classDef godot fill:#8b5cf6,stroke:#6d28d9,color:#fff
    classDef logic fill:#3b82f6,stroke:#1d4ed8,color:#fff

    class A1,B1 godot
    class A2,B2 logic
</div>
<figcaption>Direct ENet connection between two Godot peers.</figcaption>
</figure>
{{< /rawhtml >}}

Direct peer-to-peer works well for simple or local network games, but it has real limits:

- **Network restrictions** — many home routers block unsolicited inbound connections, making direct peer connections unreliable outside local networks.
- **Host authority** — all state originates from Peer A, so if the host drops, the session dies.

For online play a relay server resolves the routing problem:

{{< rawhtml >}}
<figure class="article-figure">
<div class="mermaid">
flowchart LR
    subgraph PeerA["Peer A (Godot)"]
        A1["ENetMultiplayerPeer"]
        A2["Game Logic"]
    end
    subgraph PeerB["Peer B (Godot)"]
        B1["ENetMultiplayerPeer"]
        B2["Game Logic"]
    end
    subgraph Relay["Relay Server (acts like VPN)"]
        R1["Forward traffic between peers"]
    end
    subgraph Wrapper["Matchmaking / API Wrapper"]
        W1["Friend Finder / Session Manager"]
    end
    A1 -- "Connect via relay" --> R1
    B1 -- "Connect via relay" --> R1
    R1 -- "Forward packets" --> A1
    R1 -- "Forward packets" --> B1
    A2 -- "send input/state" --> A1
    B2 -- "send input/state" --> B1
    A1 -- "receive remote state" --> A2
    B1 -- "receive remote state" --> B2
    W1 -- "Provides peer addresses / relay info" --> A1
    W1 -- "Provides peer addresses / relay info" --> B1

    classDef godot fill:#8b5cf6,stroke:#6d28d9,color:#fff
    classDef logic fill:#3b82f6,stroke:#1d4ed8,color:#fff
    classDef relay fill:#f87171,stroke:#dc2626,color:#fff
    classDef match fill:#10b981,stroke:#047857,color:#fff

    class A1,B1 godot
    class A2,B2 logic
    class R1 relay
    class W1 match
</div>
<figcaption>Peers exchange game state through a relay after matchmaking.</figcaption>
</figure>
{{< /rawhtml >}}

---

## Peer-to-Server

A central authoritative server is a cleaner model for online multiplayer: all clients connect to one endpoint, the server owns state, and any client can join or drop without taking others down.

### Godot Client → Godot Server (ENet)

One approach keeps everything inside the Godot ecosystem. A Python HTTP API acts as a matchmaker: when a client asks for a game, the API spins up a headless Godot instance and returns its port.

{{< rawhtml >}}
<figure class="article-figure">
<div class="mermaid">
flowchart LR
    Peer["Godot Peer (Client)"]
    API["Python Server (HTTP API)"]
    Manager["Godot Instance Manager"]
    GS["Godot Server Instance"]

    Peer -->|"HTTP Request: Get Port"| API
    API --> Manager
    Manager -->|"Launches Instance"| GS
    API -->|"Returns Port"| Peer
    Peer -->|"Game Connection"| GS

    classDef client fill:#3b82f6,stroke:#1d4ed8,color:#fff
    classDef server fill:#f87171,stroke:#dc2626,color:#fff
    classDef infra fill:#10b981,stroke:#047857,color:#fff
    classDef api fill:#facc15,stroke:#ca8a04,color:#000

    class Peer client
    class GS server
    class Manager infra
    class API api
</div>
<figcaption>A Python API starts a headless Godot server and returns its port to the client.</figcaption>
</figure>
{{< /rawhtml >}}

The downside: each Godot server instance still carries full engine overhead, which limits how many concurrent games a single host can support.

### Godot → Custom Server (C++ / Go / Python UDP)

> **This is the core approach for NodeStrike.** Bypassing ENet lets us write only the code we actually need—no scene tree, no physics tick, no engine overhead.

For reference material on raw UDP: [UDP server–client implementation in C/C++](https://www.geeksforgeeks.org/cpp/udp-server-client-implementation-c/)

**Why UDP over TCP?**
- **Lower latency** — no handshake or retransmission delay; stale packets are simply dropped.
- **Higher throughput** — less per-packet overhead means more state updates per second.
- **Scalability** — a single-threaded UDP loop can handle hundreds of clients without thread-contention or kernel TCP buffers becoming a bottleneck.

---

## The NodeStrike Benchmarking Project

To rigorously compare a custom C++ UDP server against Godot's ENet under identical load, NodeStrike was built to scale from a handful of clients up to hundreds. Here is what that work involved.

### Phase 1 — Moving from Azure to GCP

Azure's student quotas, restricted regions, and connection-drop issues made large-scale VM fleets impractical. Switching to Google Cloud Platform (GCP) gave us stable, fast VM provisioning and teardown at the scale required.

### Phase 2 — Automation Scripts

Three Python tools drive the whole pipeline:

| Script | Role |
|:---|:---|
| `gcp_nodestrike_fleet.py` | Provisions 1 server VM + 3 client VMs, uploads and compiles code, runs tests, downloads logs, tears everything down. |
| `discpatch.py` | Orchestrates a test campaign—ramps client counts slowly (1 → 10 → 11 → … → 300), holding each state for a set window to find the exact degradation threshold. |
| `analyze_granular_results.py` | Processes millions of data points into CSV files and HTML reports covering CPU, tick rate, ping, and failure events. |

### Phase 3 — Protocol Fixes

Before running the large tests, critical issues were found and fixed:

- **8-bit player ID overflow** — the C++ server used `uint8_t` IDs, which would wrap around after 255 players. Upgraded to 32-bit IDs and added packet chunking to stay within MTU.
- **Godot ENet payload size** — ENet was sending full Dictionary snapshots. Switched to a packed `PackedByteArray` binary format, dramatically cutting CPU load.
- **C++ ping measurement** — the server was reporting 0 ms latency because no round-trip timing existed. Added a ping/pong packet system for accurate latency under load.

### Phase 4 — Final Benchmark

With both protocol fixes in, the full benchmark ran 8 times per server: a ladder from 1 to 300 clients and 20-minute holds at 180, 260, 270 and 300 clients. Early quick runs made it look like ENet fell apart after about 148 clients, but the full runs showed otherwise. The results and graphs are in [Final Results](#final-results).

---

## Running the Tools

After authenticating with `gcloud auth login`, run a full test campaign with the dispatcher:

```powershell
python ".\southfire server\discpatch.py" `
  --project tonal-feat-507919-j7 `
  --profile granular `
  --execute
```

By default this tests both ENet and C++ from 1 up to 300 clients, holding each count for 10 seconds and repeating 3 times. Reports are saved automatically to `bench_results_gcp/`.

---

## Final Results

The finished paper is **Custom UDP Server vs. Godot ENet: A Cloud Benchmark of Multiplayer Server Capacity** (CSC 499 Senior Research Methods, Fall 2026, mentored by Dr. Girard). It reran everything with both protocol fixes applied, 8 full runs per server, and 10 seconds per client step, so these numbers replace the early quick runs.

📄 **[Download the full paper (PDF, 23 pages)](/papers/NodeStrike_Custom_UDP_vs_Godot_ENet.pdf)**

### The short answer

- **Ping:** ENet was slightly faster, by 0.5 to 2.2 ms, at every load.
- **Missed snapshots:** the C++ server kept almost every snapshot. ENet started missing them above about 160 clients, and the misses grew into the thousands per run.
- **Dropped clients:** neither server dropped a single client, all the way to 300.
- **The real limit was the test machines.** At 299 clients the servers were only using 13% (C++) and 17% (ENet) CPU, while the client VMs running the bots were at 88 to 94%. Neither server hit its own ceiling.

So, for a Godot developer: **ENet is enough** when a couple of milliseconds of ping matter more than an occasional lost snapshot and you stay under roughly 160 clients. **A custom server pays off** when every snapshot matters at high client counts, at the cost of building everything ENet gives you for free.

### The setup

Both servers ran the same workload, **NodeStrike**: a 20×20 grid where every client is a bot that moves one tile per tick and reports its position. The server runs at **20 Hz** (one tick every 50 ms). Each tick it reads the positions that came in, updates its player table, and sends every client a **snapshot** of where everyone is (16 + 12N bytes for N players).

Everything ran on Google Cloud in one zone: one `e2-standard-2` server VM and three `n2-standard-4` client VMs, all driven by an automated harness.

{{< rawhtml >}}
<figure class="paper-figure">
<a href="/graphs/nodestrike/final/test-setup.png"><img src="/graphs/nodestrike/final/test-setup.png" alt="Test setup: a local control machine drives one server VM and three client VMs on Google Cloud" loading="lazy"></a>
<figcaption>Where a test runs. The local runner creates the VMs, starts the server and bots, and downloads the results.</figcaption>
</figure>
{{< /rawhtml >}}

| Term | Meaning |
|:---|:---|
| Ping | Time from a client's last position update until the next snapshot arrives (includes waiting for the next tick) |
| Gap | A missing snapshot sequence number, meaning that snapshot was lost |
| Tick rate | Ticks the server actually completes per second. Healthy is about 20 Hz |

There were two tests, each run **8 times per server**:

1. **Progressive ladder:** add clients one at a time from 1 up to 300, holding each count for 10 seconds. This shows where performance starts to slip.
2. **20-minute hold:** ramp up to a fixed load (180, 260, 270 or 300 clients) and hold it for 20 minutes with no new clients. This shows whether performance stays steady.

### Test 1: progressive ladder

Mean of 8 runs at selected client counts (lowest and highest run in brackets):

| Server | Clients | Ping (ms) | Gaps per 10 s | Tick (Hz) | Server CPU |
|:---|---:|---:|---:|---:|---:|
| C++ | 100 | 29 (26–31) | 0 | 20.00 | 4.4% |
| C++ | 200 | 33 (32–35) | 0 | 20.00 | 8.9% |
| C++ | 299 | 39 (38–41) | 0 | 20.00 | 13.3% |
| ENet | 100 | 28 (25–30) | 0 | 20.01 | 4.7% |
| ENet | 200 | 33 (32–34) | 10 (7–16) | 20.00 | 9.5% |
| ENet | 299 | 37 (36–40) | 145 (116–201) | 19.99 | 16.6% |

Over a whole ladder run, the C++ server missed **0 snapshots in 7 of 8 runs** (5 in the other). ENet missed between **3,807 and 6,951** per run. Both servers kept 100% of clients responding and held 20 Hz the whole way.

{{< rawhtml >}}
<figure class="paper-figure">
<a href="/graphs/nodestrike/final/ladder-results.png"><img src="/graphs/nodestrike/final/ladder-results.png" alt="Ladder results for C++ and ENet from 10 to 299 clients: latency, packet gaps, packet handling, clients responding, tick rate, server CPU" loading="lazy"></a>
<figcaption>Test 1, progressive ladder. Mean of 8 runs; the shaded band spans the lowest to the highest run. ENet's gaps start climbing around 160 clients while the C++ line stays at zero.</figcaption>
</figure>
{{< /rawhtml >}}

The servers weren't the bottleneck. The client VMs running the bots got close to maxed out while the servers barely worked:

{{< rawhtml >}}
<figure class="paper-figure">
<a href="/graphs/nodestrike/final/cpu-ladder.png"><img src="/graphs/nodestrike/final/cpu-ladder.png" alt="CPU use on the ladder: client VMs approach 88 to 94 percent, server VMs stay at or below 17 percent" loading="lazy"></a>
<figcaption>CPU use on the ladder (mean of 8 runs). The test stopped at the limit of the client machines, not the servers.</figcaption>
</figure>
{{< /rawhtml >}}

### Test 2: 20-minute holds

At 300 clients, both servers stayed stable for the full 20 minutes. Every client kept responding, each got about 20 snapshots per second, and the tick rate stayed at 20 Hz.

- **C++:** ping held near 39 ms, with a median of 0 missed snapshots per run.
- **ENet:** ping held near 37 ms, but it missed about 70 to 95 snapshots every 10 seconds, a median of 11,391 per run. That's only 0.16% of all snapshots (0.21% in the worst run), but it never stopped.
- **Server CPU** averaged about 11% for C++ and 16% for ENet.

{{< rawhtml >}}
<figure class="paper-figure">
<a href="/graphs/nodestrike/final/hold-300.png"><img src="/graphs/nodestrike/final/hold-300.png" alt="300-client hold over 20 minutes: latency, packet gaps, packet handling, clients responding, tick rate, server CPU" loading="lazy"></a>
<figcaption>Test 2, 20-minute hold at 300 clients. Median of 8 runs; the band spans the 25th to 75th percentile.</figcaption>
</figure>
{{< /rawhtml >}}

Here are the gaps and latency at every hold target. ENet's gaps grow with the load, while the C++ server stays flat at zero:

{{< rawhtml >}}
<figure class="paper-figure">
<a href="/graphs/nodestrike/final/hold-all-targets.png"><img src="/graphs/nodestrike/final/hold-all-targets.png" alt="Packet gaps and latency during the 20-minute holds at 180, 260, 270 and 300 clients" loading="lazy"></a>
<figcaption>Test 2 at every target. Median of 8 runs; the band spans the 25th to 75th percentile.</figcaption>
</figure>
{{< /rawhtml >}}

### Hypothesis tests

Each test compares the 8 runs of one server against the 8 runs of the other (α = 0.05, two-sided). Ping used Welch's t test. Gaps used the Mann–Whitney test, since many C++ runs had zero.

| Hypothesis | Load | C++ | ENet | p | Result |
|:---|:---|---:|---:|---:|:---|
| H1: ping differs | Ladder 200–299 | 35.8 ms | 34.1 ms | < 0.001 | Differs, **ENet lower** |
| H1: ping differs | Hold 300 | 39.0 ms | 36.8 ms | < 0.001 | Differs, **ENet lower** |
| H2: gaps differ | Ladder 200–299 | 0 | 4,569 | ≈ 0.0002 | Differs, **ENet more** |
| H2: gaps differ | Hold 300 | 1 | 11,781 | ≈ 0.0002 | Differs, **ENet more** |
| H3: dropped clients differ | All runs | 0 of 40 | 0 of 40 | 1.0 | No difference |

The ping result went the opposite way from what I expected going in: I thought the custom server would win on latency, and it didn't. ENet had lower ping at every load I tested (the paper has all six loads). The gap result matched the prediction. At low loads (10–150 clients) the gap difference was tiny (0.6 vs. 6.5 per run) and doesn't hold up after a Bonferroni correction, so the real difference starts above about 160 clients.

{{< rawhtml >}}
<figure class="paper-figure">
<a href="/graphs/nodestrike/final/per-run-tests.png"><img src="/graphs/nodestrike/final/per-run-tests.png" alt="Per-run mean ping and snapshot gaps for each load, C++ against ENet" loading="lazy"></a>
<figcaption>Every run behind the tests. Left: ENet's ping sits 0.5 to 2.2 ms below C++ at every load. Right: gaps on a log scale (plotted as gaps + 1), where most C++ runs sit at zero.</figcaption>
</figure>
{{< /rawhtml >}}

### Limitations

- The client VMs ran out of CPU before either server did, so neither server's maximum capacity was found.
- Everything ran in one cloud zone on one server size. Home internet adds delay and loss that wasn't tested.
- Ping is a proxy (it includes the wait for the next tick), and gaps are counted at the protocol level. Both are good for comparing the two servers, but they aren't absolute network measurements.

### What changed from the early runs

Early quick runs (1 repetition, 3 seconds per step) made it look like ENet fell apart after about 148 clients, with p95 latency over 2,000 ms. With the full method, that didn't hold up: ENet never dropped a client and its ping stayed at about 40 ms or less. What does hold up is that ENet loses more snapshots as load grows.

Considering how much work each one takes, Godot's ENet server is still a good choice for most games. The custom C++ server earns its extra effort when you need every snapshot at high player counts. Thanks to Dr. Girard for mentoring this project!

---

## How Do Different Games Handle Multiplayer?

While building NodeStrike, two broad models emerged:

1. **Real-time / authoritative-server multiplayer**
   A live copy of the game state runs on a server. Players interact with it in real time; every position and action is authoritative. Time and latency matter — a 200 ms spike is immediately felt. Used by shooters, MOBAs, racing games.

2. **Turn-based / message-passing multiplayer**
   State is a set of numbers; turns are transmitted as messages. There is no live simulation — only discrete state transitions. Latency is irrelevant. Used by chess, card games, and other async strategy games.


