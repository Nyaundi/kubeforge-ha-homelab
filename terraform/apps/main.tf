terraform {
  required_version = ">= 1.6"
  required_providers {
    kubernetes = { source = "hashicorp/kubernetes", version = "~> 2.33" }
    helm       = { source = "hashicorp/helm", version = "~> 2.16" }
  }
}

variable "kubeconfig_path" {
  type    = string
  default = "~/.kube/kubeforge.yaml"
}

variable "immich_chart_version" {
  description = "Pin after reading the chart release notes."
  type        = string
  default     = "0.9.3"
}

provider "kubernetes" {
  config_path = pathexpand(var.kubeconfig_path)
}

provider "helm" {
  kubernetes {
    config_path = pathexpand(var.kubeconfig_path)
  }
}

resource "kubernetes_namespace" "photos" {
  metadata { name = "photos" }
}

# Self-hosted photo library with face search. Check values against the chart
# docs for the pinned version before the first apply.
resource "helm_release" "immich" {
  name       = "immich"
  namespace  = kubernetes_namespace.photos.metadata[0].name
  repository = "https://immich-app.github.io/immich-charts"
  chart      = "immich"
  version    = var.immich_chart_version
  values     = [file("${path.module}/immich-values.yaml")]
}
