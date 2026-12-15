terraform {
  required_version = ">= 1.6"
}

variable "nodes" {
  description = "Node name to static IP. The first key (sorted) becomes the cluster-init server."
  type        = map(string)
  default = {
    "k3s-1" = "192.168.1.11"
    "k3s-2" = "192.168.1.12"
    "k3s-3" = "192.168.1.13"
  }
}

variable "api_vip" {
  description = "kube-vip floating API address, added as a TLS SAN."
  type        = string
  default     = "192.168.1.10"
}

variable "ssh_user" {
  type    = string
  default = "ubuntu"
}

variable "ssh_private_key_path" {
  type    = string
  default = "~/.ssh/id_ed25519"
}

variable "k3s_token" {
  description = "Shared cluster secret. Pass via TF_VAR_k3s_token, never commit it."
  type        = string
  sensitive   = true
}

variable "k3s_version" {
  description = "Pin the k3s release so all nodes match."
  type        = string
  default     = "v1.31.4+k3s1"
}

locals {
  names       = sort(keys(var.nodes))
  first_name  = local.names[0]
  first_ip    = var.nodes[local.first_name]
  joiner_name = [for n in local.names : n if n != local.first_name]
}

# Node 1 starts the embedded-etcd cluster.
resource "terraform_data" "init_server" {
  input = { ip = local.first_ip, version = var.k3s_version }

  connection {
    type        = "ssh"
    host        = local.first_ip
    user        = var.ssh_user
    private_key = file(pathexpand(var.ssh_private_key_path))
  }

  provisioner "remote-exec" {
    inline = [
      "installer=$(curl -sfL https://get.k3s.io) && printf '%s\\n' \"$installer\" | INSTALL_K3S_VERSION='${var.k3s_version}' K3S_TOKEN='${var.k3s_token}' sudo -E sh -s - server --cluster-init --tls-san ${local.first_ip} --tls-san ${var.api_vip} --disable servicelb",
    ]
  }
}

# Nodes 2 and 3 join as servers, so all three run etcd (quorum is 2 of 3).
resource "terraform_data" "join_server" {
  for_each   = toset(local.joiner_name)
  depends_on = [terraform_data.init_server]

  input = { ip = var.nodes[each.key], version = var.k3s_version }

  connection {
    type        = "ssh"
    host        = var.nodes[each.key]
    user        = var.ssh_user
    private_key = file(pathexpand(var.ssh_private_key_path))
  }

  provisioner "remote-exec" {
    inline = [
      "curl -sfL https://get.k3s.io | INSTALL_K3S_VERSION='${var.k3s_version}' K3S_TOKEN='${var.k3s_token}' sudo -E sh -s - server --server https://${local.first_ip}:6443",
    ]
  }
}

output "next_step" {
  value = "mkdir -p ~/.kube && (umask 077; touch ~/.kube/kubeforge.yaml && chmod 600 ~/.kube/kubeforge.yaml && ssh -i '${pathexpand(var.ssh_private_key_path)}' ${var.ssh_user}@${local.first_ip} 'sudo -n cat /etc/rancher/k3s/k3s.yaml' > ~/.kube/kubeforge.yaml), then replace 127.0.0.1 with ${local.first_ip}"
}
