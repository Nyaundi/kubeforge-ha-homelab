# 0023: Allow a script on one blog page, for the 3D model

Status: proposed. It becomes accepted when the pull request is merged.

## Problem

The architecture is easier to learn as a 3D model than as flat diagrams. The blog's Content-Security-Policy is `script-src 'none'`, and 3D in a browser needs JavaScript.

## Decision

- The page lives at `blog.njsafaris.com/3d/`, in the same image as the blog.
- `blog/nginx.conf` allows `script-src 'self'` under `/3d/` only. Every other path keeps `script-src 'none'`. Inline scripts and scripts from other sites stay blocked everywhere.
- three.js 0.187.0 is copied into the repository (`blog/assets/3d/vendor`), with its npm integrity value recorded.
- `blog/assets/3d/model.yaml` is the only source for the scene and the text. A link, request or part that points at something unknown fails the Hugo build.
- The model is a dated snapshot. It never contacts the cluster.

## Alternatives rejected

- **Scripts allowed on the whole blog:** simpler, but every post would lose a protection it doesn't need to lose.
- **GitHub Pages:** stays up in a power cut and needs no policy change. It splits the blog across two hosts. This is the fallback if the page must survive outages.
- **three.js from a CDN:** less to store, but a third party could then change what the page runs, and would see every visitor.
- **Live data from the cluster:** it would need a public path to the Kubernetes API.

## Risk

- The snapshot goes stale. Update `model.yaml` when an app or a layer is added, and change `snapshot`.
- three.js isn't tracked by Dependabot, because it is a copy. Check for updates when the page changes. The page takes no input from visitors apart from a search box, which is never sent anywhere.
- nginx drops inherited headers in a location that sets its own, so the four headers are repeated in the `/3d/` block. Change both places together.
