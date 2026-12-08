---
title: "NodeStrike Execution"
date: 2026-10-04
description: "How a custom UDP server compares with Godot ENet in a 300-client NodeStrike benchmark."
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
> **Update (December 2026):** The final results are in. See [NodeStrike Results](/posts/nodestrikeresults/) or download the [full paper](/papers/NodeStrike_Custom_UDP_vs_Godot_ENet.pdf). The numbers below come from early runs and were replaced by the final 8-run benchmark.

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

### Phase 4 — 300-Client Results

> These early results were superseded. In the final runs neither server dropped a client up to 300, ENet's ping stayed at about 40 ms or less, and the real difference was missed snapshots above about 160 clients. See [NodeStrike Results](/posts/nodestrikeresults/).

| Backend | Result |
|:---|:---|
| **C++ UDP** | ✅ 300 clients, ~19 Hz tick rate, <5% server CPU, 7 ms p95 latency |
| **Godot ENet** | ⚠️ 300 clients connected, but degraded sharply after ~148 clients — p95 latency exceeded 2,000 ms. Server CPU stayed low; the client VMs running headless Godot hit 100% CPU, revealing that ENet is expensive on the *client* side. |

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

## Collected Data and Benchmarks

The interactive charts below use [Plotly](https://github.com/plotly/plotly.js).

> **Experiment Configuration:** The graphs below use an expedited run — 1 repetition and 3 seconds per state — rather than the full 3 repetitions × 10 seconds shown in the table. The full configuration is the target for the final paper.

| Setting | Value |
|---|---:|
| Backends | ENet binary snapshots, then C++ UDP |
| Client counts | `1`, then `10`–`300` |
| States per backend | 292 |
| Repetitions | 1 |
| Time per state | 3 seconds |
| Total measurements | 1,752 |
| Server VM | `e2-standard-2` |
| Client VMs | 3 × `e2-standard-2` |
| Zone | `us-central1-a` |
| Join requirement | 99% |
| C++ tick requirement | 18 Hz |
| Incomplete snapshot limit | 1% |
| Raw measurement time | 4 hr 52 min |
| Actual time taken | 7 hours |

*(Raw data: [Google Sheets](https://docs.google.com/spreadsheets/d/1rQc6ibDetFkvrBfHuUWH_5sg4bLNB1bK8w70V8-WLwM/edit?gid=0#gid=0))*

### Received Rate vs. Target Clients

{{< graph metric="receive_per_client_sec" src="/graphs/nodestrike/received-rate-vs-target-clients.svg" alt="ENet and C++ received messages per client per second versus target clients." >}}

Each backend has 292 recorded points: 1 client, then 10–300 in single increments. Values are unsmoothed, including the ENet spike at 300 clients.

### Packet Loss Events vs. Target Clients

{{< graph metric="loss_events" src="/graphs/nodestrike/packet-loss-events-vs-target-clients.svg" alt="ENet and C++ recorded packet loss events versus target clients." >}}

`loss_events` is a raw event count, not a percentage. C++ records zero loss events at every client count in this dataset. Measurement durations vary, so counts are not normalized per second.

---

## How Do Different Games Handle Multiplayer?

While building NodeStrike, two broad models emerged:

1. **Real-time / authoritative-server multiplayer**
   A live copy of the game state runs on a server. Players interact with it in real time; every position and action is authoritative. Time and latency matter — a 200 ms spike is immediately felt. Used by shooters, MOBAs, racing games.

2. **Turn-based / message-passing multiplayer**
   State is a set of numbers; turns are transmitted as messages. There is no live simulation — only discrete state transitions. Latency is irrelevant. Used by chess, card games, and other async strategy games.


