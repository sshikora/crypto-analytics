# Private store for the agent eval's frozen data snapshots. The snapshots hold CoinGecko data, which stays out of the
# public repository; the repository commits only a reference to the snapshot it was graded against.
resource "aws_s3_bucket" "eval" {
  bucket = "${var.project_name}-${var.environment}-eval-snapshots"
}

resource "aws_s3_bucket_ownership_controls" "eval" {
  bucket = aws_s3_bucket.eval.id

  rule {
    object_ownership = "BucketOwnerEnforced"
  }
}

resource "aws_s3_bucket_public_access_block" "eval" {
  bucket = aws_s3_bucket.eval.id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_server_side_encryption_configuration" "eval" {
  bucket = aws_s3_bucket.eval.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

# A snapshot is never overwritten in place, but versioning keeps one recoverable if it is
resource "aws_s3_bucket_versioning" "eval" {
  bucket = aws_s3_bucket.eval.id

  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "eval" {
  bucket = aws_s3_bucket.eval.id

  rule {
    id     = "expire-replaced-versions"
    status = "Enabled"

    filter {}

    noncurrent_version_expiration {
      noncurrent_days = 90
    }
  }

  depends_on = [aws_s3_bucket_versioning.eval]
}
