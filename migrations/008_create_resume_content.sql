-- Legacy migration slot. Older databases already have resume_content; fresh databases do not need it.
SELECT 1;
