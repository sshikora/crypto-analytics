# AWS Cognito User Pool for user authentication

# Verify the entire domain for SES
resource "aws_ses_domain_identity" "main" {
  domain = var.domain_name
}

# Enable DKIM for email authentication
resource "aws_ses_domain_dkim" "main" {
  domain = aws_ses_domain_identity.main.domain
}

# Route53 DNS records for SES domain verification
resource "aws_route53_record" "ses_verification" {
  zone_id = var.route53_zone_id
  name    = "_amazonses.${var.domain_name}"
  type    = "TXT"
  ttl     = 600
  records = [aws_ses_domain_identity.main.verification_token]
}

# Route53 DNS records for DKIM
resource "aws_route53_record" "ses_dkim" {
  count   = 3
  zone_id = var.route53_zone_id
  name    = "${element(aws_ses_domain_dkim.main.dkim_tokens, count.index)}._domainkey.${var.domain_name}"
  type    = "CNAME"
  ttl     = 600
  records = ["${element(aws_ses_domain_dkim.main.dkim_tokens, count.index)}.dkim.amazonses.com"]
}

resource "aws_cognito_user_pool" "main" {
  name = "${var.project_name}-${var.environment}-users"

  # Username configuration
  username_attributes      = ["email"]
  auto_verified_attributes = ["email"]

  # Password policy
  password_policy {
    minimum_length                   = 8
    require_lowercase                = true
    require_numbers                  = true
    require_symbols                  = true
    require_uppercase                = true
    temporary_password_validity_days = 7
  }

  # Account recovery
  account_recovery_setting {
    recovery_mechanism {
      name     = "verified_email"
      priority = 1
    }
  }

  # Email configuration - use SES with custom domain
  # Since cryptoquantlab.com is verified in SES, we can send from any email under this domain
  email_configuration {
    email_sending_account  = "DEVELOPER"
    source_arn             = aws_ses_domain_identity.main.arn
    from_email_address     = "Crypto Quant Lab <noreply@${var.domain_name}>"
    reply_to_email_address = "support@${var.domain_name}"
  }

  # Verification message
  verification_message_template {
    default_email_option = "CONFIRM_WITH_CODE"
    email_subject        = "CryptoQuantLab - Verify your email"
    email_message        = "Welcome to CryptoQuantLab! Your verification code is {####}"
  }

  # User attribute schema
  schema {
    name                     = "email"
    attribute_data_type      = "String"
    required                 = true
    mutable                  = true
    developer_only_attribute = false

    string_attribute_constraints {
      min_length = 1
      max_length = 256
    }
  }

  schema {
    name                     = "terms_accepted"
    attribute_data_type      = "String"
    required                 = false
    mutable                  = true
    developer_only_attribute = false

    string_attribute_constraints {
      min_length = 0
      max_length = 256
    }
  }

  schema {
    name                     = "terms_accepted_date"
    attribute_data_type      = "String"
    required                 = false
    mutable                  = true
    developer_only_attribute = false

    string_attribute_constraints {
      min_length = 0
      max_length = 256
    }
  }

  # MFA configuration (optional, off by default)
  mfa_configuration = "OFF"

  # Admin create user config
  admin_create_user_config {
    allow_admin_create_user_only = false

    invite_message_template {
      email_message = "Your username is {username} and temporary password is {####}."
      email_subject = "Your temporary password for ${var.project_name}"
      sms_message   = "Your username is {username} and temporary password is {####}."
    }
  }

  # User pool add-ons
  user_pool_add_ons {
    advanced_security_mode = "OFF"
  }

  tags = {
    Name        = "${var.project_name}-${var.environment}-user-pool"
    Environment = var.environment
    Project     = var.project_name
  }
}

# User Pool Client for frontend
resource "aws_cognito_user_pool_client" "web" {
  name         = "${var.project_name}-${var.environment}-web-client"
  user_pool_id = aws_cognito_user_pool.main.id

  # Client settings
  generate_secret                               = false
  refresh_token_validity                        = 30
  access_token_validity                         = 1
  id_token_validity                             = 1
  enable_token_revocation                       = true
  prevent_user_existence_errors                 = "ENABLED"
  enable_propagate_additional_user_context_data = false

  token_validity_units {
    access_token  = "hours"
    id_token      = "hours"
    refresh_token = "days"
  }

  # Supported auth flows
  explicit_auth_flows = [
    "ALLOW_USER_PASSWORD_AUTH",
    "ALLOW_REFRESH_TOKEN_AUTH",
    "ALLOW_USER_SRP_AUTH",
  ]

  # Supported identity providers
  supported_identity_providers = ["COGNITO"]

  # Callback URLs
  callback_urls = var.callback_urls
  logout_urls   = var.logout_urls

  # OAuth settings
  allowed_oauth_flows_user_pool_client = true
  allowed_oauth_flows                  = ["code", "implicit"]
  allowed_oauth_scopes                 = ["email", "openid", "profile"]

  # Read/write attributes
  read_attributes = [
    "email",
    "email_verified",
    "custom:terms_accepted",
    "custom:terms_accepted_date",
  ]

  write_attributes = [
    "email",
    "custom:terms_accepted",
    "custom:terms_accepted_date",
  ]
}

# User Pool Domain
resource "aws_cognito_user_pool_domain" "main" {
  domain       = "${var.project_name}-${var.environment}-auth"
  user_pool_id = aws_cognito_user_pool.main.id
}

# DynamoDB table for user preferences
resource "aws_dynamodb_table" "user_preferences" {
  name         = "${var.project_name}-${var.environment}-user-preferences"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "userId"

  attribute {
    name = "userId"
    type = "S"
  }

  tags = {
    Name        = "${var.project_name}-${var.environment}-user-preferences"
    Environment = var.environment
    Project     = var.project_name
  }
}

# DynamoDB table for notification rules
resource "aws_dynamodb_table" "notification_rules" {
  name         = "${var.project_name}-${var.environment}-notification-rules"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "ruleId"

  attribute {
    name = "ruleId"
    type = "S"
  }

  attribute {
    name = "userId"
    type = "S"
  }

  # GSI for querying rules by userId
  global_secondary_index {
    name            = "userId-index"
    hash_key        = "userId"
    projection_type = "ALL"
  }

  tags = {
    Name        = "${var.project_name}-${var.environment}-notification-rules"
    Environment = var.environment
    Project     = var.project_name
  }
}

# DynamoDB table for notifications
resource "aws_dynamodb_table" "notifications" {
  name         = "${var.project_name}-${var.environment}-notifications"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "notificationId"

  attribute {
    name = "notificationId"
    type = "S"
  }

  attribute {
    name = "userId"
    type = "S"
  }

  attribute {
    name = "createdAt"
    type = "S"
  }

  # GSI for querying notifications by userId, sorted by createdAt
  global_secondary_index {
    name            = "userId-createdAt-index"
    hash_key        = "userId"
    range_key       = "createdAt"
    projection_type = "ALL"
  }

  # TTL to automatically delete old notifications after 30 days
  ttl {
    attribute_name = "expiresAt"
    enabled        = true
  }

  tags = {
    Name        = "${var.project_name}-${var.environment}-notifications"
    Environment = var.environment
    Project     = var.project_name
  }
}

# One row per user per day counting questions asked of the risk agent, for its daily limit; rows expire after a week
resource "aws_dynamodb_table" "agent_usage" {
  name         = "${var.project_name}-${var.environment}-agent-usage"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "userId"
  range_key    = "day"

  attribute {
    name = "userId"
    type = "S"
  }

  attribute {
    name = "day"
    type = "S"
  }

  ttl {
    attribute_name = "expiresAt"
    enabled        = true
  }

  tags = {
    Name        = "${var.project_name}-${var.environment}-agent-usage"
    Environment = var.environment
    Project     = var.project_name
  }
}

# One row per user holding the coins and quantities they entered on the portfolio page. Holdings are personal
# financial data: point-in-time recovery keeps a deleted or overwritten list recoverable for 35 days.
resource "aws_dynamodb_table" "portfolio_holdings" {
  name         = "${var.project_name}-${var.environment}-portfolio-holdings"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "userId"

  attribute {
    name = "userId"
    type = "S"
  }

  point_in_time_recovery {
    enabled = true
  }

  tags = {
    Name        = "${var.project_name}-${var.environment}-portfolio-holdings"
    Environment = var.environment
    Project     = var.project_name
  }
}

# IAM policy for accessing DynamoDB from backend
resource "aws_iam_policy" "dynamodb_access" {
  name        = "${var.project_name}-${var.environment}-dynamodb-access"
  description = "Policy for accessing user preferences DynamoDB table"

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "dynamodb:GetItem",
          "dynamodb:PutItem",
          "dynamodb:UpdateItem",
          "dynamodb:DeleteItem",
          "dynamodb:Query",
          "dynamodb:Scan",
          "dynamodb:BatchGetItem",
          "dynamodb:BatchWriteItem",
        ]
        Resource = [
          aws_dynamodb_table.user_preferences.arn,
          aws_dynamodb_table.notification_rules.arn,
          "${aws_dynamodb_table.notification_rules.arn}/index/*",
          aws_dynamodb_table.notifications.arn,
          "${aws_dynamodb_table.notifications.arn}/index/*",
          aws_dynamodb_table.agent_usage.arn,
          aws_dynamodb_table.portfolio_holdings.arn,
        ]
      }
    ]
  })
}

# Lets the backend look up a user's current email address when sending alerts
resource "aws_iam_policy" "user_lookup" {
  name        = "${var.project_name}-${var.environment}-cognito-user-lookup"
  description = "Read user attributes from the Cognito user pool"

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = ["cognito-idp:AdminGetUser"]
        Resource = aws_cognito_user_pool.main.arn
      }
    ]
  })
}
