#!/usr/bin/env python3
"""Generate the flagship post's renders and diagrams as SVG (own work, no external assets).

    python3 blog/tools/diagrams.py            # writes blog/static/images/kubeforge-ha-homelab/*.svg
    blog/tools/render-png.sh                  # SVG -> PNG with headless Chromium

Isometric scenes use a tiny projector; flat diagrams use boxes and arrows.
No emails, visitor IPs or tokens appear in any image.
"""
import math
import os

OUT = os.path.join(os.path.dirname(__file__), "..", "static", "images", "kubeforge-ha-homelab")

BG = "#0b1220"
INK = "#e2e8f0"
MUTED = "#94a3b8"
CARD = "#16213a"
LINE = "#334155"
TEAL = "#2dd4bf"
BLUE = "#60a5fa"
AMBER = "#fbbf24"
RED = "#f87171"
VIOLET = "#a78bfa"
GREEN = "#4ade80"
FONT = "Inter, 'Segoe UI', Helvetica, Arial, sans-serif"
MONO = "'JetBrains Mono', Menlo, Consolas, monospace"


def shade(hex_color, f):
    h = hex_color.lstrip("#")
    r, g, b = (int(h[i:i + 2], 16) for i in (0, 2, 4))
    if f >= 1:
        r, g, b = (min(255, int(c + (255 - c) * (f - 1))) for c in (r, g, b))
    else:
        r, g, b = (int(c * f) for c in (r, g, b))
    return f"#{r:02x}{g:02x}{b:02x}"


def esc(t):
    return t.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


class Svg:
    def __init__(self, w, h, title):
        self.w, self.h, self.parts = w, h, []
        self.title = title

    def add(self, s):
        self.parts.append(s)

    def text(self, x, y, t, size=16, fill=INK, weight=400, anchor="start", mono=False, opacity=1):
        fam = MONO if mono else FONT
        self.add(f'<text xml:space="preserve" x="{x:.1f}" y="{y:.1f}" font-family="{fam}" font-size="{size}" '
                 f'font-weight="{weight}" fill="{fill}" text-anchor="{anchor}" opacity="{opacity}">{esc(t)}</text>')

    def save(self, name):
        defs = f'''<defs>
  <radialGradient id="glow" cx="50%" cy="40%" r="70%"><stop offset="0" stop-color="#1b2a4a"/><stop offset="1" stop-color="{BG}"/></radialGradient>
  <filter id="soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="8"/></filter>
  <marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="context-stroke"/></marker>
</defs>'''
        body = "\n".join(self.parts)
        svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {self.w} {self.h}" width="{self.w}" height="{self.h}" role="img">\n'
               f'<title>{esc(self.title)}</title>\n{defs}\n'
               f'<rect width="100%" height="100%" fill="url(#glow)"/>\n{body}\n</svg>\n')
        os.makedirs(OUT, exist_ok=True)
        with open(os.path.join(OUT, name + ".svg"), "w") as f:
            f.write(svg)


# ---------- isometric ----------
class Iso:
    def __init__(self, svg, cx, cy, s=1.0):
        self.svg, self.cx, self.cy, self.s = svg, cx, cy, s

    def p(self, x, y, z=0):
        c, si = math.cos(math.radians(30)), math.sin(math.radians(30))
        return (self.cx + (x - y) * c * self.s, self.cy + (x + y) * si * self.s - z * self.s)

    def poly(self, pts, fill, stroke=None, sw=1, opacity=1):
        d = " ".join(f"{a:.1f},{b:.1f}" for a, b in (self.p(*q) for q in pts))
        st = f' stroke="{stroke}" stroke-width="{sw}" stroke-linejoin="round"' if stroke else ""
        self.svg.add(f'<polygon points="{d}" fill="{fill}"{st} opacity="{opacity}"/>')

    def box(self, x, y, z, w, d, h, color, edge=None):
        edge = edge or shade(color, 1.35)
        self.poly([(x, y + d, z), (x + w, y + d, z), (x + w, y + d, z + h), (x, y + d, z + h)], shade(color, 0.62), edge, 0.8)
        self.poly([(x + w, y, z), (x + w, y + d, z), (x + w, y + d, z + h), (x + w, y, z + h)], shade(color, 0.8), edge, 0.8)
        self.poly([(x, y, z + h), (x + w, y, z + h), (x + w, y + d, z + h), (x, y + d, z + h)], color, edge, 0.8)

    def shadow(self, x, y, w, d, pad=10):
        self.poly([(x - pad, y - pad, 0), (x + w + pad, y - pad, 0), (x + w + pad, y + d + pad, 0), (x - pad, y + d + pad, 0)],
                  "#000", opacity=0.28)

    def label(self, x, y, z, t, size=15, fill=INK, weight=600, anchor="middle", mono=False):
        a, b = self.p(x, y, z)
        self.svg.text(a, b, t, size, fill, weight, anchor, mono)

    def line(self, a, b, color, w=2.5, dash=None, marker=False):
        (x1, y1), (x2, y2) = self.p(*a), self.p(*b)
        da = f' stroke-dasharray="{dash}"' if dash else ""
        mk = ' marker-end="url(#arr)"' if marker else ""
        self.svg.add(f'<line x1="{x1:.1f}" y1="{y1:.1f}" x2="{x2:.1f}" y2="{y2:.1f}" stroke="{color}" stroke-width="{w}" stroke-linecap="round"{da}{mk}/>')

    # devices
    def laptop(self, x, y, accent):
        self.shadow(x, y, 150, 100)
        self.box(x, y, 0, 150, 100, 8, "#9aa4b2")                      # base (silver)
        self.poly([(x + 14, y + 16, 8.2), (x + 136, y + 16, 8.2), (x + 136, y + 66, 8.2), (x + 14, y + 66, 8.2)], "#2a3140")  # keyboard
        for r in range(4):
            yy = y + 22 + r * 11
            self.poly([(x + 20, yy, 8.4), (x + 130, yy, 8.4), (x + 130, yy + 6, 8.4), (x + 20, yy + 6, 8.4)], "#3b4456")
        self.poly([(x + 55, y + 74, 8.3), (x + 95, y + 74, 8.3), (x + 95, y + 92, 8.3), (x + 55, y + 92, 8.3)], "#7d8796")  # trackpad
        # screen, hinged at y=y, leaning back
        self.poly([(x, y, 8), (x + 150, y, 8), (x + 150, y - 22, 104), (x, y - 22, 104)], "#8b95a3", shade("#8b95a3", 1.3), 0.8)
        self.poly([(x + 8, y - 2, 16), (x + 142, y - 2, 16), (x + 142, y - 20, 98), (x + 8, y - 20, 98)], "#0d1526")
        # terminal lines on the screen
        for i, (ln, col) in enumerate([(0.8, accent), (0.55, MUTED), (0.7, MUTED), (0.4, accent), (0.62, MUTED)]):
            z = 88 - i * 13
            yy = y - 2 - (18 * (z - 16) / 82)
            self.poly([(x + 18, yy, z), (x + 18 + 110 * ln, yy, z), (x + 18 + 110 * ln, yy, z - 4), (x + 18, yy, z - 4)], col, opacity=0.85)

    def minipc(self, x, y, accent):
        self.shadow(x, y, 120, 130)
        self.box(x, y, 0, 120, 130, 26, "#2b2f36")
        # front face (y+d side is the left/front in our projection): vents and LED
        for i in range(7):
            xx = x + 14 + i * 9
            self.poly([(xx, y + 130, 6), (xx + 4, y + 130, 6), (xx + 4, y + 130, 20), (xx, y + 130, 20)], "#15181d")
        self.poly([(x + 96, y + 130, 11), (x + 104, y + 130, 11), (x + 104, y + 130, 15), (x + 96, y + 130, 15)], accent)
        self.poly([(x + 20, y + 20, 26.2), (x + 60, y + 20, 26.2), (x + 60, y + 26, 26.2), (x + 20, y + 26, 26.2)], "#c62828")  # red accent stripe

    def router(self, x, y):
        self.shadow(x, y, 120, 80)
        self.box(x, y, 0, 120, 80, 18, "#e5e7eb", "#ffffff")
        for i in range(5):
            self.poly([(x + 18 + i * 14, y + 80, 9), (x + 24 + i * 14, y + 80, 9), (x + 24 + i * 14, y + 80, 13), (x + 18 + i * 14, y + 80, 13)], GREEN)
        self.line((x + 15, y + 10, 18), (x + 15, y + 10, 70), "#cbd5e1", 4)
        self.line((x + 105, y + 10, 18), (x + 105, y + 10, 70), "#cbd5e1", 4)

    def shelf(self, x, y, w, d):
        self.box(x, y, -14, w, d, 14, "#3a2f28", "#5b4a3e")


def cable(iso, pts, color, w=3):
    d = "M" + " L".join(f"{a:.1f},{b:.1f}" for a, b in (iso.p(*q) for q in pts))
    iso.svg.add(f'<path d="{d}" fill="none" stroke="{color}" stroke-width="{w}" stroke-linecap="round" stroke-linejoin="round" opacity="0.9"/>')


def pill(svg, x, y, t, color, size=15, mono=True):
    w = len(t) * size * (0.62 if mono else 0.56) + 24
    svg.add(f'<rect x="{x - w / 2:.1f}" y="{y - size:.1f}" width="{w:.1f}" height="{size * 1.9:.1f}" rx="{size:.1f}" fill="{shade(color, 0.25)}" stroke="{color}" stroke-width="1.5"/>')
    svg.text(x, y + size * 0.35, t, size, color, 600, "middle", mono)


# ---------- hero ----------
def hero():
    s = Svg(1600, 900, "KubeForge: three-node HA Kubernetes cluster, isometric render")
    s.add(f'<ellipse cx="800" cy="560" rx="620" ry="220" fill="{TEAL}" opacity="0.05" filter="url(#soft)"/>')
    iso = Iso(s, 760, 300, 1.25)
    iso.shelf(-40, -40, 620, 300)
    iso.laptop(0, 60, TEAL)
    iso.minipc(210, 40, BLUE)
    iso.minipc(390, 40, VIOLET)
    iso.router(150, 330)
    cable(iso, [(75, 160, 0), (75, 260, -14), (175, 330, 0)], TEAL)
    cable(iso, [(270, 170, 0), (240, 260, -14), (215, 330, 0)], BLUE)
    cable(iso, [(450, 170, 0), (430, 260, -14), (255, 330, 0)], VIOLET)
    # VIP floating above
    a, b = iso.p(260, 90, 230)
    s.add(f'<ellipse cx="{a:.0f}" cy="{b + 6:.0f}" rx="150" ry="38" fill="{AMBER}" opacity="0.12" filter="url(#soft)"/>')
    pill(s, a, b, "VIP 192.168.1.10:6443", AMBER, 20)
    for tx, ty, col in [(75, 60, TEAL), (270, 100, BLUE), (450, 100, VIOLET)]:
        iso.line((tx, ty, 120 if tx == 75 else 40), (260, 90, 210), col, 1.6, "4 6")
    iso.label(75, 175, -40, "k3s-1 · EliteBook 840 G5", 17, TEAL)
    iso.label(270, 185, -40, "k3s-2 · M720q", 17, BLUE)
    iso.label(450, 185, -40, "k3s-3 · M720q", 17, VIOLET)
    iso.label(210, 440, -30, "home router · no open ports", 15, MUTED, 500)
    s.text(70, 90, "KubeForge", 54, INK, 800)
    s.text(70, 132, "3-node HA Kubernetes homelab · Nairobi", 24, MUTED, 500)
    for i, t in enumerate(["kubeadm v1.38 · stacked etcd (3)", "kube-vip · Flannel · MetalLB · Traefik",
                           "Longhorn · CloudNativePG · Sealed Secrets", "Argo CD · Cloudflare Tunnel · Tailscale"]):
        s.text(70, 200 + i * 30, t, 17, INK if i % 2 == 0 else MUTED, 500, mono=True)
    s.save("hero-cluster")


def physical():
    s = Svg(1600, 900, "Physical layout: router with DHCP reservations, three nodes, MacBook workstation")
    iso = Iso(s, 930, 300, 0.9)
    iso.router(200, 260)
    iso.laptop(-60, -40, TEAL)
    iso.minipc(200, -60, BLUE)
    iso.minipc(420, -60, VIOLET)
    # MacBook outside the cluster
    iso.laptop(560, 300, MUTED)
    cable(iso, [(15, 60, 0), (60, 200, 0), (225, 260, 0)], TEAL)
    cable(iso, [(260, 70, 0), (260, 260, 0)], BLUE)
    cable(iso, [(480, 70, 0), (300, 260, 0)], VIOLET)
    iso.line((560, 360, 10), (320, 320, 10), MUTED, 2, "6 6")
    # dashed cluster boundary
    iso.poly([(-110, -110, 0), (590, -110, 0), (590, 120, 0), (-110, 120, 0)], "none", TEAL, 1.5)
    iso.label(15, 110, -36, "k3s-1  .11", 18, TEAL, mono=True)
    iso.label(260, 110, -36, "k3s-2  .12", 18, BLUE, mono=True)
    iso.label(480, 110, -36, "k3s-3  .13", 18, VIOLET, mono=True)
    iso.label(260, 360, -32, "router · DHCP bindings · gw .1", 16, INK)
    iso.label(635, 430, -36, "MacBook · workstation only", 16, MUTED)
    iso.label(635, 430, -58, "Ansible · kubectl · kubeseal", 14, MUTED, 400, mono=True)
    s.text(70, 90, "Physical layout", 44, INK, 800)
    s.text(70, 128, "Wired, fixed addresses, VIP .10 and MetalLB .40–.49 kept for services", 21, MUTED, 500)
    rows = [("Node", "Machine", "RAM", "Disk"), ("k3s-1", "HP EliteBook 840 G5, i7-8650U", "16 GB", "468 G NVMe"),
            ("k3s-2", "ThinkCentre M720q, i5-8500T", "16 GB", "238 G NVMe"), ("k3s-3", "ThinkCentre M720q, i5 8th gen", "8 GB", "218 G SATA")]
    for i, r in enumerate(rows):
        y = 720 + i * 34
        for j, (cell, x) in enumerate(zip(r, (70, 190, 560, 680))):
            s.text(x, y, cell, 17, MUTED if i == 0 else INK, 700 if i == 0 else 400, mono=(j != 1))
    s.text(70, 870, "k3s-1 battery reads 0%: a charger flicker reboots it", 16, AMBER, 600)
    s.save("physical-layout")


def control_plane():
    s = Svg(1600, 900, "Control plane: three stacked-etcd nodes with kube-vip holding the API VIP")
    iso = Iso(s, 800, 330, 0.85)
    # B at top holds the VIP; drawn back to front
    nodes = [((0, 0), TEAL, "k3s-1 · holds VIP"), ((0, 360), BLUE, "k3s-2"), ((360, 0), VIOLET, "k3s-3")]
    for (x, y), col, name in nodes:
        iso.shadow(x, y, 220, 220)
        iso.box(x, y, 0, 220, 220, 30, "#1f2937")
        iso.box(x + 20, y + 20, 30, 180, 180, 26, shade(col, 0.45))
        iso.box(x + 20, y + 20, 56, 180, 180, 30, shade(col, 0.65))
        iso.box(x + 60, y + 60, 86, 100, 100, 22, col)
        iso.label(x + 110, y + 110, -70 if y or x else -60, name, 20, col, 800, mono=True)
    # etcd ring between node centres at the etcd layer
    pts = [iso.p(x + 110, y + 110, 43) for (x, y), _, _ in nodes]
    for i in range(3):
        (x1, y1), (x2, y2) = pts[i], pts[(i + 1) % 3]
        s.add(f'<line x1="{x1:.0f}" y1="{y1:.0f}" x2="{x2:.0f}" y2="{y2:.0f}" stroke="{GREEN}" stroke-width="3" stroke-dasharray="2 8" stroke-linecap="round" opacity="0.9"/>')
    a, b = iso.p(110, 110, 290)
    pill(s, a, b, "VIP 192.168.1.10:6443", AMBER, 22)
    vx, vy = iso.p(110, 110, 110)
    s.add(f'<line x1="{a:.0f}" y1="{b + 24:.0f}" x2="{vx:.0f}" y2="{vy:.0f}" stroke="{AMBER}" stroke-width="3" marker-end="url(#arr)"/>')
    # legend
    for i, (col, t) in enumerate([(TEAL, "kube-vip static pod (one wins the lease)"), (shade(TEAL, 0.65), "apiserver · scheduler · controller-manager"),
                                  (shade(TEAL, 0.45), "etcd member (stacked)"), (GREEN, "etcd peer traffic, quorum 2 of 3")]):
        y = 230 + i * 36
        s.add(f'<rect x="70" y="{y - 16}" width="22" height="22" rx="4" fill="{col}"/>')
        s.text(104, y, t, 17, INK, 500)
    s.text(70, 90, "HA control plane", 44, INK, 800)
    s.text(70, 128, "kubeadm v1.38 · stacked etcd · kube-vip lease plndr-cp-lock + gratuitous ARP", 20, MUTED, 500)
    s.text(70, 800, "One node down: VIP moves, etcd keeps quorum, API stays up.", 20, GREEN, 600)
    s.text(70, 834, "Two nodes down: quorum lost.", 20, RED, 600)
    s.text(1530, 834, "kubeconfig → https://192.168.1.10:6443, never a node IP", 17, MUTED, 500, "end", True)
    s.save("control-plane")


# ---------- flat diagrams ----------
def card(s, x, y, w, h, title, lines=(), color=BLUE, title_size=19):
    s.add(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="14" fill="{CARD}" stroke="{color}" stroke-width="2"/>')
    s.add(f'<rect x="{x}" y="{y}" width="6" height="{h}" rx="3" fill="{color}"/>')
    s.text(x + 22, y + 34, title, title_size, INK, 700)
    for i, t in enumerate(lines):
        s.text(x + 22, y + 62 + i * 24, t, 15, MUTED, 400, mono=t.startswith("`"))


def arrow(s, pts, color=MUTED, w=2.5, dash=None, label=None, lx=None, ly=None):
    d = "M" + " L".join(f"{a},{b}" for a, b in pts)
    da = f' stroke-dasharray="{dash}"' if dash else ""
    s.add(f'<path d="{d}" fill="none" stroke="{color}" stroke-width="{w}" stroke-linejoin="round"{da} marker-end="url(#arr)"/>')
    if label:
        s.text(lx, ly, label, 14, color, 600, "middle")


def zone(s, x, y, w, h, title, color):
    s.add(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="20" fill="none" stroke="{color}" stroke-width="1.5" stroke-dasharray="8 8" opacity="0.7"/>')
    s.text(x + 20, y + 30, title, 15, color, 700)


def network():
    s = Svg(1600, 980, "Network paths: public via Cloudflare Tunnel, private via LAN and Tailscale")
    s.text(60, 70, "Network paths", 40, INK, 800)
    s.text(60, 106, "Public in through Cloudflare, outbound tunnels only. Private on the LAN or over Tailscale.", 19, MUTED, 500)
    zone(s, 40, 140, 760, 330, "PUBLIC", AMBER)
    card(s, 70, 200, 250, 110, "Visitors", ["browsers, X and", "Medium links"], AMBER)
    card(s, 410, 180, 360, 230, "Cloudflare edge", ["njsafaris.com · www", "blog.njsafaris.com", "farecheck.co.ke · www", "DDoS · WAF · bot fight", "rate limit /v1/*: 30 per 10 s", "TLS 1.2+, Always HTTPS"], AMBER)
    arrow(s, [(320, 255), (405, 255)], AMBER, label="HTTPS", lx=362, ly=242)
    s.text(70, 440, "Home router: no port forwarding, nothing listens to the internet", 15, RED, 600)
    zone(s, 840, 140, 720, 800, "CLUSTER · kubeadm v1.38", TEAL)
    card(s, 870, 190, 300, 100, "tunnel kubeforge", ["cloudflared × 2", "landing, blog"], AMBER)
    card(s, 1220, 190, 310, 100, "tunnel farecheck-prod", ["cloudflared × 2, PDB", "ns fare-check"], AMBER)
    card(s, 870, 330, 300, 90, "landing + blog", ["nginx, 2 replicas each"], BLUE)
    card(s, 1220, 330, 310, 90, "FareCheck", ["app + CNPG Postgres"], BLUE)
    arrow(s, [(1020, 290), (1020, 326)], AMBER)
    arrow(s, [(1375, 290), (1375, 326)], AMBER)
    arrow(s, [(866, 240), (775, 240)], AMBER, 2.5, "6 6")
    s.text(820, 228, "outbound", 13, AMBER, 600, "middle")
    zone(s, 40, 500, 760, 440, "PRIVATE", VIOLET)
    card(s, 70, 550, 270, 120, "MacBook at home", ["LAN 192.168.1.0/24", "kubectl, browser"], VIOLET)
    card(s, 70, 770, 270, 120, "MacBook away", ["Tailscale client"], VIOLET)
    card(s, 420, 750, 360, 160, "Tailscale subnet router", ["Deployment in the cluster,", "userspace, restricted PSS", "routes .40/32 and .10/32", "ACL: .40:80,443 · .10:6443"], VIOLET)
    arrow(s, [(340, 830), (415, 830)], VIOLET, label="tailnet", lx=378, ly=818)
    card(s, 870, 470, 300, 110, "Traefik  .40", ["MetalLB L2", "*.lab.njsafaris.com"], TEAL)
    card(s, 1220, 470, 310, 110, "kube-vip  .10", ["Kubernetes API :6443"], TEAL)
    card(s, 870, 790, 660, 120, "Private apps", ["Homepage · Linkding · Miniflux · Wallabag", "Argo CD · Longhorn UI · Grafana"], BLUE)
    arrow(s, [(340, 590), (865, 530)], VIOLET, label="LAN", lx=600, ly=548)
    arrow(s, [(340, 630), (1375, 630), (1375, 584)], VIOLET, 2, "5 6")
    arrow(s, [(780, 770), (820, 770), (820, 700), (1020, 700), (1020, 584)], VIOLET)
    arrow(s, [(1020, 700), (1300, 700), (1300, 584)], VIOLET)
    arrow(s, [(1100, 580), (1100, 786)], TEAL)
    s.text(1112, 760, "Ingress", 13, TEAL, 600)
    s.text(870, 935, "NetworkPolicy enforced by kube-router (firewall-only) next to Flannel", 14, TEAL, 600)
    s.save("network-paths")


def gitops():
    s = Svg(1600, 860, "GitOps flow: pull request, CI gates, main, Argo CD app of apps, sync waves")
    s.text(60, 70, "GitOps flow", 40, INK, 800)
    s.text(60, 106, "Every change is a pull request. Argo CD pulls; nothing pushes into the cluster.", 19, MUTED, 500)
    card(s, 60, 170, 260, 150, "Pull request", ["feature branch", "Conventional Commit", "title", "ship-fare-check.sh bumps tags"], VIOLET)
    card(s, 380, 150, 330, 300, "CI gates", ["yamllint · kubeconform", "helm lint gitops/root", "Trivy config + image", "gitleaks (full history)", "CodeQL · actionlint", "shellcheck · terraform", "dependency review · links", "actions pinned by SHA"], AMBER)
    card(s, 770, 170, 230, 120, "main", ["GitHub repo", "public"], GREEN)
    arrow(s, [(320, 245), (375, 245)])
    arrow(s, [(710, 230), (765, 230)], label="merge", lx=738, ly=218)
    card(s, 1060, 150, 480, 170, "Argo CD (bootstrapped by Ansible)", ["root Application → gitops/root (Helm)", "renders one Application per component", "automated sync · prune · selfHeal"], TEAL)
    arrow(s, [(1056, 230), (1004, 230)], TEAL, 2.5, None)
    s.text(1030, 214, "pull", 14, TEAL, 600, "middle")
    waves = [("wave −2", ["sealed-secrets 2.22.0", "metallb 0.16.2"], VIOLET),
             ("wave −1", ["metallb-config", "longhorn 1.13.1"], BLUE),
             ("wave 0", ["longhorn-config · traefik 43.3.1", "cloudnative-pg 0.30.0", "metrics-server 3.14.0"], TEAL),
             ("wave 1+", ["homepage · linkding · miniflux", "wallabag · fare-check", "tailscale subnet router"], GREEN)]
    for i, (t, ls, col) in enumerate(waves):
        x = 60 + i * 375
        card(s, x, 520, 345, 170, t, ls, col)
        if i:
            arrow(s, [(x - 30, 605), (x - 4, 605)], MUTED)
    arrow(s, [(1300, 320), (1300, 480), (232, 480), (232, 515)], TEAL)
    s.text(780, 470, "sync in order", 15, TEAL, 600, "middle")
    card(s, 60, 730, 1480, 90, "Drift", ["a manual kubectl edit is reverted by selfHeal · Sealed Secrets keep only ciphertext in Git · charts pinned"], RED)
    s.save("gitops-flow")


def storage():
    s = Svg(1600, 860, "Storage and backup flow: Longhorn replicas, CloudNativePG, off-site backups in progress")
    s.text(60, 70, "Storage and backups", 40, INK, 800)
    s.text(60, 106, "Replicas survive a dead node. Only an off-site copy survives a deleted volume or a dead house.", 19, MUTED, 500)
    nodes = [("k3s-1", TEAL), ("k3s-2", BLUE), ("k3s-3", VIOLET)]
    for i, (n, col) in enumerate(nodes):
        x = 60 + i * 340
        card(s, x, 170, 310, 380, n, [], col)
    # longhorn 2-replica volume across k3s-1 and k3s-2
    def disk(x, y, t, col):
        s.add(f'<rect x="{x}" y="{y}" width="260" height="60" rx="10" fill="{shade(col, 0.3)}" stroke="{col}" stroke-width="1.5"/>')
        s.text(x + 130, y + 37, t, 15, INK, 600, "middle", True)
    disk(85, 230, "linkding vol · replica A", BLUE)
    disk(425, 230, "linkding vol · replica B", BLUE)
    s.add(f'<path d="M345,260 L420,260" stroke="{BLUE}" stroke-width="2.5" stroke-dasharray="4 6" marker-end="url(#arr)" marker-start="url(#arr)"/>')
    disk(85, 330, "pg primary · 1 replica", GREEN)
    disk(425, 330, "pg standby · 1 replica", GREEN)
    s.add(f'<path d="M345,360 L420,360" stroke="{GREEN}" stroke-width="2.5" marker-end="url(#arr)"/>')
    s.text(85, 425, "CNPG: 2 instances on", 15, GREEN, 600)
    s.text(85, 449, "different nodes, streaming", 15, GREEN, 600)
    s.text(85, 473, "replication", 15, GREEN, 600)
    disk(765, 230, "spare: rebuild target", LINE)
    disk(765, 330, "spare: failover target", LINE)
    s.text(765, 450, "longhorn: 2 replicas, apps", 14, MUTED, mono=True)
    s.text(765, 476, "longhorn-single: 1 replica,", 14, MUTED, mono=True)
    s.text(765, 498, "CNPG volumes", 14, MUTED, mono=True)
    card(s, 1110, 170, 430, 380, "Off-site target", ["Longhorn backups", "CNPG base backups + WAL", "Sealed Secrets controller key", "", "status: in progress", "not counted until a restore", "test passes"], AMBER)
    s.add(f'<path d="M1050,300 C1080,300 1080,300 1105,300" fill="none" stroke="{AMBER}" stroke-width="3" stroke-dasharray="10 8" marker-end="url(#arr)"/>')
    s.add(f'<path d="M1050,420 C1080,420 1080,420 1105,420" fill="none" stroke="{AMBER}" stroke-width="3" stroke-dasharray="10 8" marker-end="url(#arr)"/>')
    rows = [("Protects against", "Longhorn replicas", "CNPG replicas", "Off-site backup"),
            ("one node dies", "yes", "yes", "yes"),
            ("volume deleted / bad migration", "no", "no", "yes"),
            ("house fire, theft, power surge", "no", "no", "yes")]
    for i, r in enumerate(rows):
        y = 630 + i * 46
        for j, (cell, x) in enumerate(zip(r, (60, 520, 820, 1120))):
            col = MUTED if i == 0 else (INK if j == 0 else (GREEN if cell == "yes" else RED))
            s.text(x, y, cell, 18, col, 700 if i == 0 else 500)
    s.save("storage-backup")


def observability():
    s = Svg(1600, 900, "Observability and status page flow")
    s.text(60, 70, "Observability and the outside view", 40, INK, 800)
    s.text(60, 106, "Inside: metrics and logs. Outside: checks that still work when the cluster doesn't.", 19, MUTED, 500)
    zone(s, 40, 140, 840, 720, "INSIDE THE CLUSTER", TEAL)
    card(s, 70, 190, 360, 140, "Targets", ["node-exporter × 3", "ServiceMonitors: traefik,", "cloudflared, fare-check"], BLUE)
    card(s, 70, 380, 360, 140, "Pod logs", ["Grafana Alloy (Deployment)", "nginx access logs", "+ CF-IPCountry"], BLUE)
    card(s, 490, 190, 360, 140, "Prometheus", ["kube-prometheus-stack 96.6.0", "30 d on Longhorn, 20 GiB", "Alertmanager: off"], TEAL)
    card(s, 490, 380, 360, 140, "Loki", ["single binary, 7 d", "emptyDir"], TEAL)
    card(s, 490, 570, 360, 130, "Grafana", ["Longhorn 2 GiB volume", "fare-check, blog visitors"], TEAL)
    card(s, 70, 570, 360, 130, "status-push CronJob", ["every minute", "DB · error rate · p95 · nodes", "named User-Agent"], VIOLET)
    arrow(s, [(430, 260), (485, 260)], label="scrape", lx=458, ly=248)
    arrow(s, [(430, 450), (485, 450)], label="push", lx=446, ly=438)
    arrow(s, [(860, 300), (880, 300), (880, 635), (855, 635)], TEAL, 2)
    arrow(s, [(860, 450), (870, 450), (870, 600)], TEAL, 2)
    arrow(s, [(490, 300), (474, 300), (474, 545), (300, 545), (300, 566)], VIOLET, 2, "5 6")
    s.text(320, 538, "PromQL", 13, VIOLET, 600)
    zone(s, 920, 140, 640, 720, "OUTSIDE", AMBER)
    card(s, 950, 190, 580, 230, "Cloudflare Worker + D1", ["POST /api/push from the cluster", "cron probe / and /readyz every minute", "one retry before \"down\"", "no push for 5 min → \"No data\"", "data kept 92 days"], AMBER)
    card(s, 950, 460, 580, 110, "status.farecheck.co.ke", ["operational signals only, never user data"], GREEN)
    card(s, 950, 610, 580, 200, "GitHub Actions uptime probe", ["per URL: expected status + marker", "200 → body marker · 301 → Location", "opens / closes an outage issue", "cron */5, but GitHub ran it", "5 times on 18 Dec: a backstop"], AMBER)
    arrow(s, [(250, 700), (250, 790), (900, 790), (900, 360), (945, 360)], VIOLET, 2.5, label="HTTPS push every minute", lx=575, ly=778)
    arrow(s, [(1240, 420), (1240, 456)], AMBER)
    s.save("observability-status")


def incident():
    s = Svg(1600, 720, "Incident 2026-12-20: cloud-init reset k3s-1's hostname to k8s-1")
    s.text(60, 70, "Incident · 20 December 2026", 40, INK, 800)
    s.text(60, 106, "Power loss, a reboot, and cloud-init's idea of the hostname", 19, MUTED, 500)
    steps = [("Power lost", ["k3s-1 battery", "reads 0%: no", "buffer at all"], AMBER),
             ("Reboot", ["cloud-init", "set_hostname runs"], AMBER),
             ("Hostname k8s-1", ["installer name", "comes back"], RED),
             ("Wrong node", ["kubelet registers", "k8s-1; k3s-1 is", "NotReady"], RED),
             ("Stranded", ["Prometheus", "Argo CD controller", "a CNPG replica"], RED),
             ("Fix", ["hostname = inventory", "preserve_hostname:", "true"], GREEN)]
    w, gap = 220, 36
    for i, (t, ls, col) in enumerate(steps):
        x = 60 + i * (w + gap)
        card(s, x, 200, w, 170, t, ls, col, 18)
        if i:
            arrow(s, [(x - gap + 4, 285), (x - 4, 285)])
    s.add(f'<rect x="60" y="430" width="1480" height="220" rx="14" fill="#0f1a2e" stroke="{LINE}"/>')
    code = ["# ansible/playbooks/01-os-prep.yml",
            "- name: Set hostname to the inventory name",
            "  ansible.builtin.hostname:",
            '    name: "{{ inventory_hostname }}"',
            "- name: Stop cloud-init resetting the hostname on boot",
            "  ansible.builtin.copy: { dest: /etc/cloud/cloud.cfg.d/99-kubeforge-hostname.cfg, content: \"preserve_hostname: true\" }"]
    for i, ln in enumerate(code):
        s.text(90, 470 + i * 30, ln, 17, MUTED if ln.startswith("#") else INK, 400, mono=True)
    s.save("incident-hostname")


# ---------- 2026-12-21 power outage PIR ----------
PIR_OUT = os.path.join(os.path.dirname(__file__), "..", "static", "images", "power-outage-pir")


def outage_timeline():
    s = Svg(1600, 760, "Timeline of the 2026-12-21 power outage, EAT")
    s.text(60, 70, "Power outage · 21 December 2026", 40, INK, 800)
    s.text(60, 106, "All times EAT (UTC+3). 2 h 13 min down; no alert fired.", 19, MUTED, 500)
    x0, x1 = 120, 1480
    t0, t1 = 5 * 60 + 30, 9 * 60          # 05:30 .. 09:00
    def X(h, m):
        return x0 + (h * 60 + m - t0) / (t1 - t0) * (x1 - x0)
    y = 330
    # outage band
    s.add(f'<rect x="{X(5,47):.0f}" y="{y-70}" width="{X(8,0)-X(5,47):.0f}" height="140" rx="10" fill="{RED}" opacity="0.16"/>')
    s.text((X(5,47)+X(8,0))/2, y-82, "user-facing outage 05:47 → 08:00 (2 h 13 min)", 18, RED, 700, "middle")
    s.add(f'<rect x="{X(8,31):.0f}" y="{y-40}" width="{X(8,41)-X(8,31):.0f}" height="80" fill="{AMBER}" opacity="0.25"/>')
    s.add(f'<line x1="{x0}" y1="{y}" x2="{x1}" y2="{y}" stroke="{LINE}" stroke-width="3"/>')
    for h in range(6, 10):
        if h * 60 <= t1:
            xx = X(h, 0)
            s.add(f'<line x1="{xx:.0f}" y1="{y-8}" x2="{xx:.0f}" y2="{y+8}" stroke="{MUTED}" stroke-width="2"/>')
            s.text(xx, y + 92, f"{h:02d}:00", 15, MUTED, 500, "middle", True)
    events = [((5,47), "Tokens run out", ["3 nodes stop logging", "within 10 s"], RED, -1),
              ((5,47), "Probes fail", ["status page records", "every minute"], AMBER, 1),
              ((7,55), "Power back", ["nodes boot", "07:55–07:58"], GREEN, -1),
              ((8,0), "Site back", ["first good probe"], GREEN, 1),
              ((8,2), "Telemetry back", ["pushes resume"], TEAL, 1.9),
              ((8,31), "k3s-1 reboots", ["08:31–08:41, cause", "unknown, no impact"], AMBER, -1.9)]
    for (h, m), t, ls, col, side in events:
        xx = X(h, m)
        yy = y + side * 120
        s.add(f'<circle cx="{xx:.0f}" cy="{y}" r="8" fill="{col}"/>')
        s.add(f'<line x1="{xx:.0f}" y1="{y}" x2="{xx:.0f}" y2="{yy:.0f}" stroke="{col}" stroke-width="1.5" stroke-dasharray="3 4"/>')
        anchor = "end" if xx > 1300 else "start"
        tx = xx - 10 if anchor == "end" else xx + 10
        s.text(tx, yy + 6, f"{h:02d}:{m:02d}  {t}", 17, col, 700, anchor)
        for i, l in enumerate(ls):
            s.text(tx, yy + 30 + i * 22, l, 15, MUTED, 400, anchor)
    card(s, 60, 600, 470, 120, "No alert fired", ["Alertmanager off, and in the house", "status page displayed, didn't notify"], RED)
    card(s, 565, 600, 470, 120, "GitHub check missed it", ["*/5 cron ran every 3–5 h in practice", "last run 04:07, before the cut"], AMBER)
    card(s, 1070, 600, 470, 120, "No data loss", ["3/3 CNPG clusters 2/2 instances", "10/10 Longhorn volumes healthy"], GREEN)
    s.save("outage-timeline")


def alert_path():
    s = Svg(1600, 900, "Alert path before and after: in-house monitoring versus the outside-house Worker sending Telegram alerts")
    s.text(60, 70, "Where the alarm lives", 40, INK, 800)
    s.text(60, 106, "Before: every alarm was inside the house. After: the Worker outside the house sends to Telegram.", 19, MUTED, 500)
    zone(s, 40, 140, 1520, 300, "BEFORE · 2026-12-21 05:47 EAT", RED)
    zone(s, 70, 190, 700, 220, "HOUSE (power out)", RED)
    card(s, 100, 240, 300, 140, "Cluster", ["3 nodes, router, Wi-Fi", "all dark"], RED)
    card(s, 440, 240, 300, 140, "Alertmanager", ["disabled, no receivers", "would be dark anyway"], RED)
    card(s, 830, 200, 320, 200, "Status page Worker", ["Cloudflare, outside", "saw every failed minute", "…and told nobody"], AMBER)
    card(s, 1200, 200, 330, 200, "You", ["asleep", "found out at 08:00", "with no power, no Wi-Fi"], MUTED)
    arrow(s, [(1150, 300), (1195, 300)], MUTED, 2, "6 6")
    s.text(1172, 288, "✕", 18, RED, 800, "middle")
    zone(s, 40, 480, 1520, 380, "AFTER · PR #64, live", GREEN)
    zone(s, 70, 530, 420, 300, "HOUSE", TEAL)
    card(s, 100, 580, 360, 130, "Cluster", ["serves farecheck.co.ke", "status-push every minute"], TEAL)
    card(s, 580, 530, 460, 300, "Status page Worker (Cloudflare)", ["probe / and /readyz every minute", "alert after 3 bad minutes on:", "  site down · /readyz down", "  no ready DB replica · ≥ half nodes down", "  error rate ≥ 10% · no telemetry ≥ 4 min", "one batched message per minute", "hourly reminder · recovery + duration"], GREEN)
    card(s, 1120, 560, 410, 120, "Telegram bot", ["message to your phone"], GREEN)
    card(s, 1120, 710, 410, 120, "Test endpoint", ["POST /api/alert-test (admin token)", "test alert confirmed on the phone"], BLUE)
    arrow(s, [(460, 645), (575, 645)], TEAL, label="push", lx=518, ly=633)
    arrow(s, [(575, 760), (470, 760)], GREEN, 2, "5 6")
    s.text(522, 750, "probe", 14, GREEN, 600, "middle")
    arrow(s, [(1040, 620), (1115, 620)], GREEN, 3)
    s.text(1078, 600, "alert", 14, GREEN, 700, "middle")
    s.text(100, 800, "House dark → no pushes → that silence alerts.", 15, TEAL, 600)
    s.save("alert-path")


def night_timeline():
    s = Svg(1600, 620, "Three power losses on 23 December 2026 and the telemetry alert that stayed open overnight, EAT")
    s.text(60, 70, "Three power losses, one long false alarm", 40, INK, 800)
    s.text(60, 106, "23 to 24 December 2026, EAT. Red: down. Amber: site up, but no telemetry. Green: fine.", 19, MUTED, 500)
    x0, x1, t0, t1 = 250, 1540, 15 * 60, 32 * 60      # 15:00 .. 08:00 next day
    X = lambda h, m=0: x0 + (h * 60 + m - t0) / (t1 - t0) * (x1 - x0)
    rows = [("Public site", [((18, 12), (18, 38), RED), ((20, 37), (20, 48), RED)]),
            ("Telemetry", [((18, 12), (18, 38), RED), ((18, 38), (19, 19), AMBER), ((20, 37), (20, 48), RED), ((20, 48), (31, 16), AMBER)]),
            ("k3s-1", [((15, 57), (15, 59), RED), ((18, 12), (19, 18), RED), ((20, 37), (31, 15), RED)]),
            ("k3s-2, k3s-3", [((18, 12), (18, 34), RED), ((20, 37), (20, 43), RED)])]
    for i, (name, spans) in enumerate(rows):
        y = 170 + i * 80
        s.text(60, y + 31, name, 19, INK, 700)
        s.add(f'<rect x="{x0}" y="{y}" width="{x1-x0}" height="46" rx="6" fill="{GREEN}" opacity="0.35"/>')
        for a, b, c in spans:
            s.add(f'<rect x="{X(*a):.0f}" y="{y}" width="{max(3, X(*b)-X(*a)):.0f}" height="46" fill="{c}"/>')
    s.text(X(26), 170 + 80 + 30, "10 h 28 min: site up, alert still open", 17, BG, 700, "middle")
    for h in range(15, 33, 2):
        s.text(X(h), 515, f"{h % 24:02d}:00", 15, MUTED, 500, "middle", True)
    s.text(60, 575, "Public downtime: 26 min + 11 min = 37 min. The two mini PCs restarted by themselves; the laptop, k3s-1, did not.", 19, INK, 600)
    s.save("night-timeline")


if __name__ == "__main__":
    for f in (hero, physical, control_plane, network, gitops, storage, observability, incident):
        f()
    OUT = PIR_OUT
    for f in (outage_timeline, alert_path):
        f()
    OUT = os.path.join(os.path.dirname(OUT), "stuck-telemetry-pir")
    os.makedirs(OUT, exist_ok=True)
    night_timeline()
    print("wrote", sorted(os.listdir(OUT)))
