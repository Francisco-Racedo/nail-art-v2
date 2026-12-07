-- ============================================================================
-- MIGRACIÓN INTEGRAL DE GO-LIVE (HARDENING + ÍNDICES + STORAGE + TIPOS)
-- PINTADITAS NAILS — Ejecutar en el SQL Editor de Supabase (idempotente)
-- ============================================================================

-- 1. SEGURIDAD RLS Y RETIRO DE TABLAS CON PII DE REALTIME PÚBLICO
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'reservas'
    ) THEN
        ALTER PUBLICATION supabase_realtime DROP TABLE public.reservas;
    END IF;

    IF EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'configuracion'
    ) THEN
        ALTER PUBLICATION supabase_realtime DROP TABLE public.configuracion;
    END IF;
END $$;

ALTER TABLE IF EXISTS public.reservas ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.configuracion ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.config ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.servicios ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read reservas" ON public.reservas;
DROP POLICY IF EXISTS "Anon read reservas" ON public.reservas;
DROP POLICY IF EXISTS "Anon insert reservas" ON public.reservas;
DROP POLICY IF EXISTS "Anon update reservas" ON public.reservas;
DROP POLICY IF EXISTS "Anon delete reservas" ON public.reservas;

DROP POLICY IF EXISTS "Public read configuracion" ON public.configuracion;
DROP POLICY IF EXISTS "Anon read configuracion" ON public.configuracion;
DROP POLICY IF EXISTS "Anon write configuracion" ON public.configuracion;

REVOKE ALL ON TABLE public.reservas FROM anon;
REVOKE ALL ON TABLE public.configuracion FROM anon;

DROP POLICY IF EXISTS "Lectura publica de servicios" ON public.servicios;
CREATE POLICY "Lectura publica de servicios"
    ON public.servicios
    FOR SELECT
    TO anon, authenticated
    USING (true);

-- 2. BLINDAJE DE STORAGE (AUD-22) — BUCKET 'carousel'
-- Quitar políticas permisivas de escritura/borrado para público/anon.
-- Las subidas se realizan con Service Role o Signed Upload URLs (/api/admin/upload/sign).
DROP POLICY IF EXISTS "Anon upload carousel" ON storage.objects;
DROP POLICY IF EXISTS "Anon delete carousel" ON storage.objects;
DROP POLICY IF EXISTS "Public upload carousel" ON storage.objects;
DROP POLICY IF EXISTS "Public delete carousel" ON storage.objects;
DROP POLICY IF EXISTS "Public all carousel" ON storage.objects;

-- IMPORTANTE: Límite en 25 MB (26214400 bytes), NO 4.5 MB, para soportar Reels y videos CMS
-- subidos directamente vía Signed Upload URLs.
UPDATE storage.buckets
SET
    file_size_limit = 26214400,
    allowed_mime_types = ARRAY[
        'image/jpeg',
        'image/png',
        'image/webp',
        'image/gif',
        'video/mp4',
        'video/webm',
        'video/quicktime'
    ]
WHERE id = 'carousel';

-- 3. REPARAR BLOQUEO DE AGENDA POR CANCELACIONES (AUD-23)
-- Eliminar cualquier UNIQUE constraint vieja sobre (fecha, horario) que bloquee turnos cancelados
ALTER TABLE public.reservas DROP CONSTRAINT IF EXISTS reservas_fecha_horario_unique;
ALTER TABLE public.reservas DROP CONSTRAINT IF EXISTS reservas_fecha_horario_key;

-- Mantener únicamente el índice único parcial sobre turnos activos/completados
CREATE UNIQUE INDEX IF NOT EXISTS uniq_turno_activo
    ON public.reservas (fecha, horario)
    WHERE estado IN ('pendiente', 'confirmado', 'completado');

-- 4. COLUMNAS INDEXADAS EN RESERVAS (codigo_seguimiento VARCHAR(32), mp_preference_id_raw TEXT)
-- NOTA: VARCHAR(32) (NO VARCHAR(10)) porque generarCodigoPublico() genera códigos de 12 caracteres.
ALTER TABLE public.reservas
    ADD COLUMN IF NOT EXISTS codigo_seguimiento VARCHAR(32);

ALTER TABLE public.reservas
    ADD COLUMN IF NOT EXISTS mp_preference_id_raw TEXT;

-- Backfill seguro para registros históricos guardados en JSON mp_preference_id
UPDATE public.reservas
SET codigo_seguimiento = (mp_preference_id::jsonb ->> 'codigo')
WHERE codigo_seguimiento IS NULL
  AND mp_preference_id LIKE '{%'
  AND (mp_preference_id::jsonb ->> 'codigo') IS NOT NULL
  AND length(mp_preference_id::jsonb ->> 'codigo') BETWEEN 6 AND 32;

UPDATE public.reservas
SET mp_preference_id_raw = (mp_preference_id::jsonb ->> 'mpPreferenceId')
WHERE mp_preference_id_raw IS NULL
  AND mp_preference_id LIKE '{%'
  AND (mp_preference_id::jsonb ->> 'mpPreferenceId') IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_reservas_codigo_seguimiento
    ON public.reservas (codigo_seguimiento)
    WHERE codigo_seguimiento IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_reservas_mp_preference_id_raw
    ON public.reservas (mp_preference_id_raw)
    WHERE mp_preference_id_raw IS NOT NULL;

-- 5. SANITIZACIÓN DE TIPOS: servicios.precio -> INTEGER (si todavía fuera texto)
DO $$
DECLARE
    v_type text;
BEGIN
    SELECT data_type INTO v_type
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'servicios'
      AND column_name = 'precio';

    IF v_type IS NOT NULL AND v_type <> 'integer' THEN
        ALTER TABLE public.servicios
            ALTER COLUMN precio TYPE INTEGER
            USING COALESCE(NULLIF(regexp_replace(precio::text, '\D', '', 'g'), ''), '0')::integer;
    END IF;
END $$;

-- 6. VERIFICACIÓN FINAL (solo lectura — revisar resultados en la pestaña Results)
SELECT
    c.relname AS tabla,
    c.relrowsecurity AS rls_activo
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relname IN ('reservas', 'configuracion', 'config', 'servicios')
ORDER BY c.relname;

SELECT indexname, indexdef
FROM pg_indexes
WHERE schemaname = 'public'
  AND tablename = 'reservas'
  AND indexname IN (
      'uniq_turno_activo',
      'idx_reservas_codigo_seguimiento',
      'idx_reservas_mp_preference_id_raw'
  );

SELECT column_name, data_type, character_maximum_length
FROM information_schema.columns
WHERE table_schema = 'public'
  AND (
      (table_name = 'servicios' AND column_name = 'precio')
      OR (table_name = 'reservas' AND column_name IN ('codigo_seguimiento', 'mp_preference_id_raw'))
  );

SELECT id, public, file_size_limit, allowed_mime_types
FROM storage.buckets
WHERE id = 'carousel';
