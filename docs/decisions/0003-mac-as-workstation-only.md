# 0003: Mac as workstation only

Status: accepted.

## Problem

The MacBook is always with me. Should it be part of the cluster?

## Decision

No. The Mac runs `kubectl`, `helm`, `k9s`, SSH and Ansible against the VIP. It holds the lab SSH key (0012) and the kubeconfig, nothing more.

## Alternatives rejected

- **Mac as a control-plane node via a VM:** arm64 vs amd64 images, sleeps when the lid shuts, leaves the house. An etcd member that disappears daily turns 3 of 3 into a constant 2 of 3.

## Risk (and how I would detect it)

- The Mac holds the only admin kubeconfig and SSH key. Lose it and I fall back to the node consoles. Mitigation: kubeconfig is re-copyable from any control plane; SSH key recovery is in 0012.

## My reasoning (James)

Cluster members should be boring and always on. The Mac is neither. Keeping it as the operator box also separates who runs commands from where things run, which is the same split I want in any environment: the place you deploy from is not part of what you deploy.
