CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS products_search_trgm ON products
  USING gin ((coalesce(brand,'') || ' ' || name) gin_trgm_ops);
