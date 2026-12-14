ALTER TABLE "products" ADD COLUMN "slug" text;--> statement-breakpoint
DO $$
DECLARE
	product RECORD;
	base text;
	candidate text;
	suffix integer;
BEGIN
	-- Backfill from the style number: lowercase, non-alphanumerics to single
	-- hyphens, trimmed. Collisions get -2, -3, ... suffixes in a stable order.
	FOR product IN SELECT id, style_number FROM products ORDER BY style_number, id LOOP
		base := trim(both '-' from regexp_replace(lower(product.style_number), '[^a-z0-9]+', '-', 'g'));
		IF base = '' THEN
			base := 'product';
		END IF;
		candidate := rtrim(left(base, 120), '-');
		suffix := 1;
		WHILE EXISTS (SELECT 1 FROM products WHERE slug = candidate) LOOP
			suffix := suffix + 1;
			candidate := rtrim(left(base, 120 - length('-' || suffix)), '-') || '-' || suffix;
		END LOOP;
		UPDATE products SET slug = candidate WHERE id = product.id;
	END LOOP;
END $$;--> statement-breakpoint
ALTER TABLE "products" ALTER COLUMN "slug" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_slug_key" UNIQUE("slug");--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_slug_format_check" CHECK (char_length("slug") between 1 and 120 and "slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$');
