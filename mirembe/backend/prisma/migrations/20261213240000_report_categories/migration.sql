-- A report can name more than one kind of help. Existing reports keep their single category.
ALTER TABLE "PublicReport" ADD COLUMN "categories" "SupportCategory"[] NOT NULL DEFAULT ARRAY[]::"SupportCategory"[];
UPDATE "PublicReport" SET "categories" = ARRAY["category"] WHERE cardinality("categories") = 0;
