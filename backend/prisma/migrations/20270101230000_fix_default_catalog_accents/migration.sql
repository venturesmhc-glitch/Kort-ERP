-- Los catalogos base se creaban sin tildes ni enies. Solo toca los nombres
-- originales: lo que el negocio haya renombrado queda como esta, y si ya existe
-- el nombre correcto en la misma categoria no se pisa.
UPDATE "parameter_categories" SET "name" = 'Categorías de costos'
WHERE "key" = 'categorias-costos' AND "name" = 'Categorias de costos';

UPDATE "parameter_categories" SET "name" = 'Categorías de ingresos'
WHERE "key" = 'categorias-ingresos' AND "name" = 'Categorias de ingresos';

UPDATE "parameter_items" AS item SET "name" = fix.correcto
FROM (VALUES
  ('tipos-corte', 'Corte clasico', 'Corte clásico'),
  ('tipos-corte', 'Diseno', 'Diseño'),
  ('tipos-producto', 'Cosmetica', 'Cosmética')
) AS fix(catalogo, actual, correcto), "parameter_categories" AS cat
WHERE cat."id" = item."categoryId"
  AND cat."key" = fix.catalogo
  AND item."name" = fix.actual
  AND NOT EXISTS (
    SELECT 1 FROM "parameter_items" AS otro
    WHERE otro."categoryId" = item."categoryId" AND otro."name" = fix.correcto
  );
