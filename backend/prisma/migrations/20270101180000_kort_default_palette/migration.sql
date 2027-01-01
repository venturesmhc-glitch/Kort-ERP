-- La paleta por defecto pasa a ser la de Kort (la de la agenda).
ALTER TABLE "business_settings" ALTER COLUMN "themePrimary" SET DEFAULT '#1f2a5a';
ALTER TABLE "business_settings" ALTER COLUMN "themeSecondary" SET DEFAULT '#2a3770';
ALTER TABLE "business_settings" ALTER COLUMN "themeAccent" SET DEFAULT '#f26b4f';

-- Solo los negocios que nunca eligieron colores (los tres siguen en el valor
-- viejo por defecto). Los que personalizaron alguno quedan como estan.
UPDATE "business_settings"
SET "themePrimary" = '#1f2a5a', "themeSecondary" = '#2a3770', "themeAccent" = '#f26b4f'
WHERE lower("themePrimary") = '#1d4ed8'
  AND lower("themeSecondary") = '#0f172a'
  AND lower("themeAccent") = '#dc2626';
