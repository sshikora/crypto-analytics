output "bucket_name" {
  description = "The private bucket holding the agent eval's data snapshots"
  value       = aws_s3_bucket.eval.bucket
}
