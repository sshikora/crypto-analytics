variable "domain_name" {
  description = "The domain name for email (e.g., cryptoquantlab.com)"
  type        = string
}

variable "environment" {
  description = "Environment name (e.g., production, staging)"
  type        = string
}

variable "route53_zone_id" {
  description = "Route53 hosted zone ID for DNS records"
  type        = string
}

variable "apex_txt_records" {
  description = "Other TXT values for the domain itself, such as search engine verification; they share one record with SPF"
  type        = list(string)
  default     = []
}

variable "google_dkim_value" {
  description = "Google Workspace DKIM TXT record value (get from Google admin console)"
  type        = string
  default     = ""
}
