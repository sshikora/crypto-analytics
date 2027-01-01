output "user_pool_id" {
  description = "The ID of the Cognito User Pool"
  value       = aws_cognito_user_pool.main.id
}

output "user_pool_arn" {
  description = "The ARN of the Cognito User Pool"
  value       = aws_cognito_user_pool.main.arn
}

output "user_pool_client_id" {
  description = "The ID of the Cognito User Pool Client"
  value       = aws_cognito_user_pool_client.web.id
}

output "user_pool_domain" {
  description = "The domain of the Cognito User Pool"
  value       = aws_cognito_user_pool_domain.main.domain
}

output "user_pool_endpoint" {
  description = "The endpoint of the Cognito User Pool"
  value       = aws_cognito_user_pool.main.endpoint
}

output "dynamodb_table_name" {
  description = "The name of the DynamoDB table for user preferences"
  value       = aws_dynamodb_table.user_preferences.name
}

output "dynamodb_table_arn" {
  description = "The ARN of the DynamoDB table for user preferences"
  value       = aws_dynamodb_table.user_preferences.arn
}

output "notification_rules_table_name" {
  description = "The name of the DynamoDB table for notification rules"
  value       = aws_dynamodb_table.notification_rules.name
}

output "notifications_table_name" {
  description = "The name of the DynamoDB table for notifications"
  value       = aws_dynamodb_table.notifications.name
}

output "agent_usage_table_name" {
  description = "The name of the DynamoDB table counting each user's daily questions to the risk agent"
  value       = aws_dynamodb_table.agent_usage.name
}

output "portfolio_holdings_table_name" {
  description = "The name of the DynamoDB table holding each user's portfolio holdings"
  value       = aws_dynamodb_table.portfolio_holdings.name
}

output "dynamodb_access_policy_arn" {
  description = "The ARN of the IAM policy for DynamoDB access"
  value       = aws_iam_policy.dynamodb_access.arn
}

output "user_lookup_policy_arn" {
  description = "IAM policy ARN for reading Cognito user attributes"
  value       = aws_iam_policy.user_lookup.arn
}

output "ses_domain_verification_token" {
  description = "SES domain verification token to add to DNS"
  value       = aws_ses_domain_identity.main.verification_token
}

output "ses_dkim_tokens" {
  description = "DKIM tokens for email authentication"
  value       = aws_ses_domain_dkim.main.dkim_tokens
}
