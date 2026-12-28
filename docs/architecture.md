# Architecture

For an interactive version, open [the cluster in 3D](https://blog.njsafaris.com/3d/).

Diagrams are Mermaid, so GitHub renders them. Target design: kubeadm, 3 stacked-etcd control planes, kube-vip VIP. Build state is in the README.

## 1. Physical and network layout

```mermaid
flowchart TB
    ISP([ISP fibre]) --> ONT["ZTE F670L ONT / router<br/>12V, DHCP reservations"]
    DCUPS["12V DC mini UPS"] -. powers .-> ONT
    ONT --> SW["Unmanaged gigabit switch"]
    SW --- EB["k3s-1 .11<br/>EliteBook 840 G5<br/>i7-8650U, 16 GB<br/>control plane"]
    SW --- M1["k3s-2 .12<br/>M720q Tiny<br/>i5-8500T, 16 GB<br/>control plane"]
    SW --- M2["k3s-3 .13<br/>M720q Tiny<br/>8 GB → 16 GB<br/>control plane"]
    SW --- MAC["MacBook<br/>workstation only<br/>kubectl, helm, k9s, ssh"]
    ONT -. Wi-Fi .- PHONE["Phone / other devices"]
```

All nodes use Ethernet, not Wi-Fi. Each node gets a fixed IP through a DHCP reservation on the router.

## 2. Cluster layout (kubeadm, stacked etcd, kube-vip)

```mermaid
flowchart LR
    KUBECTL["Mac: kubectl"] --> VIP(("VIP 192.168.1.10:6443<br/>kube-vip ARP<br/>held by one node"))
    subgraph Cluster["kubeadm v1.38: 3 control planes, Flannel 10.244.0.0/16"]
        direction LR
        subgraph N1["k3s-1 .11"]
            V1["kube-vip"]
            A1["apiserver, ctrl-mgr, scheduler"]
            E1[("etcd 1")]
        end
        subgraph N2["k3s-2 .12"]
            V2["kube-vip"]
            A2["apiserver, ctrl-mgr, scheduler"]
            E2[("etcd 2")]
        end
        subgraph N3["k3s-3 .13"]
            V3["kube-vip"]
            A3["apiserver, ctrl-mgr, scheduler"]
            E3[("etcd 3")]
        end
        E1 <--> E2
        E2 <--> E3
        E1 <--> E3
    end
    VIP --> A1
    VIP -.-> A2
    VIP -.-> A3
```

kube-vip on every node competes for one Kubernetes lease (`plndr-cp-lock`). The winner binds the VIP and sends gratuitous ARP; if it dies another takes over in seconds.

etcd needs a majority (2 of 3). One node can fail and the cluster keeps working. Two failures lose quorum.

## 3. Remote access

```mermaid
flowchart LR
    ME["Me, away from home"] --> TS["Tailscale"]
    TS --> NODES["Tailscale on the nodes<br/>(or a subnet router)"]
    NODES --> K3S["Kubernetes API and services"]
    ONT["Home router<br/>likely CGNAT, no port forwarding"] -. not exposed .- K3S
```

No ports are forwarded on the ISP router. Access goes out through Tailscale instead of in through the router.

## 4. Build order

```mermaid
flowchart TD
    S1["1. Back up Windows data from the EliteBook"] --> S2["2. Flash Ubuntu Server USB<br/>balenaEtcher or Ventoy"]
    S2 --> S3["3. Install Ubuntu on EliteBook<br/>BIOS: power on after AC loss"]
    S3 --> S4["4. DHCP reservations, Ethernet, switch"]
    S4 --> S5["5. kubeadm init on EliteBook behind kube-vip VIP"]
    S5 --> S6["6. Buy and install the two M720q<br/>same Ubuntu and BIOS settings"]
    S6 --> S7["7. Join them as control planes<br/>etcd quorum of 3"]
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
    A["Ubuntu 26.04<br/>static IPs, swap off, containerd"] --> B["Tailscale"]
    B --> C["kubeadm init behind VIP<br/>+ 2 control planes joined"]
    C --> D["Flannel CNI<br/>(kube-vip is part of step C)"]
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
