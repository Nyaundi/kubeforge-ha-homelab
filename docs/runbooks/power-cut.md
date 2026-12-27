# Runbook: power cuts

Use the kubeforge cluster, never the default context:

```bash
export KUBECONFIG=~/.kube/kubeforge.yaml
kubectl config view --minify | grep server   # https://192.168.1.10:6443
```

## Before a planned cut

Public sites go down from step 1. Start about 15 minutes before the cut.

First check that all three nodes are `Ready` (`kubectl get nodes`). If one is off, start it before step 1. Otherwise its database pods are likely to stay `Terminating` and step 2 won't finish.

1. Stop the databases cleanly. This also leaves no database pods to get stuck later.

   ```bash
   for c in fare-check miniflux wallabag; do kubectl annotate cluster -n $c $c-db cnpg.io/hibernation=on --overwrite; done
   ```

2. Wait until this prints nothing (about a minute):

   ```bash
   kubectl get pods -A -l cnpg.io/podRole=instance --no-headers
   ```

3. Shut down all three nodes. Each asks for your sudo password.

   ```bash
   ssh -t k3s-1 sudo shutdown -h now
   ssh -t k3s-2 sudo shutdown -h now
   ssh -t k3s-3 sudo shutdown -h now
   ```

4. When their lights are off, unplug them. That protects them if the power flickers, and stops them starting early.

## When power is back and stable

1. Plug in and start **all three** nodes. Press the power button on any that stay off, k3s-1 in particular.
2. Wait until all three are `Ready`: `kubectl get nodes`
3. Start the databases:

   ```bash
   for c in fare-check miniflux wallabag; do kubectl annotate cluster -n $c $c-db cnpg.io/hibernation-; done
   ```

4. Check: databases at 2/2, and <https://status.farecheck.co.ke> all green.

   ```bash
   kubectl get clusters.postgresql.cnpg.io -A
   ```

## After an unplanned cut: FareCheck is down but nodes are Ready

Symptom: one node is `NotReady`, a database shows 0 ready, and one of its pods is `Terminating` on the dead node. The operator waits for that pod.

Since [ADR 0020](../decisions/0020-database-recovery-with-a-dead-node.md), database pods are no longer evicted from a dead node, so this should be rare. It can still happen if a pod was already being deleted when its node lost power.

**First choice:** start the dead node. The database recovers by itself.

**If it can't be started:** go and confirm the node is really off. Then remove the stuck pod:

```bash
kubectl get pods -A -l cnpg.io/podRole=instance -o wide
kubectl delete pod -n fare-check <stuck-pod> --force --grace-period=0
```

Never do this if the node might still be running. Two copies could then use the same data.

## What has been tested

- Hibernate and wake, on a throwaway cluster on 25 December 2026: stopped in 65 s, 2/2 again in 46 s, data intact.
- The stuck state, reproduced on the same cluster. Releasing the stuck pod brought the database back in 44 s.
- Not tested: the force delete against a real dead node, and the full shutdown of all three nodes.

Background: [PIR 2026-12-25](../incidents/2026-12-25-two-power-cuts-database-stall.md).
