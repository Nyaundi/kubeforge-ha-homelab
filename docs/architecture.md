# Architecture

Diagrams are Mermaid, so GitHub renders them. They show the proposed design, not what is built yet.

## 1. Physical and network layout

```mermaid
flowchart TB
    ISP([ISP fibre]) --> ONT["ZTE F670L ONT / router<br/>12V, DHCP reservations"]
    DCUPS["12V DC mini UPS"] -. powers .-> ONT
    ONT --> SW["Unmanaged gigabit switch"]
    SW --- EB["hl-eb01<br/>EliteBook 840 G5<br/>i7-8650U, 16 GB, 477 GB SSD<br/>k3s server"]
    SW --- M1["hl-m720q-01<br/>M720q Tiny<br/>i5-8500T, 16 GB, 256 GB NVMe<br/>k3s server"]
    SW --- M2["hl-m720q-02<br/>M720q Tiny<br/>i5-8500T, 16 GB, 256 GB NVMe<br/>k3s server"]
    SW --- MAC["MacBook<br/>workstation only<br/>kubectl, helm, k9s, ssh"]
    ONT -. Wi-Fi .- PHONE["Phone / other devices"]
```

All nodes use Ethernet, not Wi-Fi. Each node gets a fixed IP through a DHCP reservation on the router.

## 2. Cluster layout (k3s, embedded etcd)

```mermaid
flowchart LR
    subgraph Cluster["k3s cluster: 3 servers, each runs control plane and workloads"]
        direction LR
        subgraph N1["hl-eb01"]
            A1["API server"]
            E1[("etcd member 1")]
            W1["workloads"]
        end
        subgraph N2["hl-m720q-01"]
            A2["API server"]
            E2[("etcd member 2")]
            W2["workloads"]
        end
        subgraph N3["hl-m720q-02"]
            A3["API server"]
            E3[("etcd member 3")]
            W3["workloads"]
        end
        E1 <--> E2
        E2 <--> E3
        E1 <--> E3
    end
    KUBECTL["Mac: kubectl"] --> A1
    KUBECTL -.-> A2
    KUBECTL -.-> A3
```

etcd needs a majority (2 of 3). One node can fail and the cluster keeps working. Two failures lose quorum.

## 3. Remote access

```mermaid
flowchart LR
    ME["Me, away from home"] --> TS["Tailscale"]
    TS --> NODES["Tailscale on the nodes<br/>(or a subnet router)"]
    NODES --> K3S["k3s API and services"]
    ONT["Home router<br/>likely CGNAT, no port forwarding"] -. not exposed .- K3S
```

No ports are forwarded on the ISP router. Access goes out through Tailscale instead of in through the router.

## 4. Build order

```mermaid
flowchart TD
    S1["1. Back up Windows data from the EliteBook"] --> S2["2. Flash Ubuntu Server USB<br/>balenaEtcher or Ventoy"]
    S2 --> S3["3. Install Ubuntu on EliteBook<br/>BIOS: power on after AC loss"]
    S3 --> S4["4. DHCP reservations, Ethernet, switch"]
    S4 --> S5["5. k3s on EliteBook as first server"]
    S5 --> S6["6. Buy and install the two M720q<br/>same Ubuntu and BIOS settings"]
    S6 --> S7["7. Join them as servers<br/>etcd quorum of 3"]
    S7 --> S8["8. Tailscale, manifests in Git, backups"]
    S8 --> S9["9. Break things on purpose<br/>kill a node, cut power, drain"]
```

## 5. Failure view

```mermaid
flowchart TD
    F1{"What fails?"} --> One["One node"] --> OK1["Cluster stays up.<br/>Pods reschedule if they have replicas."]
    F1 --> Two["Two nodes"] --> BAD1["Quorum lost.<br/>API read-only or down."]
    F1 --> Power["House power cut"] --> BAD2["All nodes stop.<br/>EliteBook battery lasts a while.<br/>Clean shutdown before long outages."]
    F1 --> Net["Router or switch"] --> BAD3["Nodes cannot talk.<br/>Single point of failure."]
```

## 6. Platform stack and bootstrap order

```mermaid
flowchart TD
    A["Ubuntu Server 24.04<br/>static IPs, swap off"] --> B["Tailscale"]
    B --> C["k3s --cluster-init<br/>+ 2 servers joined"]
    C --> D["kube-vip<br/>API VIP 192.168.1.10"]
    D --> E["Traefik ingress"]
    E --> F["Sealed Secrets (0007)"]
    F --> G["Argo CD"]
    G --> H["cert-manager"]
    G --> I["kube-prometheus-stack"]
    G --> J["Loki + Grafana Alloy"]
    G --> K["cloudflared (0008)"]
    G --> L["Apps: Immich (0009), Jellyfin, Vaultwarden, ..."]
    I --> J
```

Logging: Loki runs in single-binary mode with filesystem storage and 7 to 14 days retention, so it fits the 8 GB node. Grafana Alloy collects pod logs (Promtail is deprecated). Grafana from kube-prometheus-stack is the single UI for metrics and logs. Pin Loki to a 16 GB node.
