#!/bin/bash
set -euo pipefail
awslocal s3 mb s3://email-platform-local || true
awslocal s3api put-bucket-versioning --bucket email-platform-local --versioning-configuration Status=Enabled
for q in email-send contact-import ses-events webhook-delivery file-scan campaign-send inbound-email; do
  awslocal sqs create-queue --queue-name "$q" >/dev/null
 done
