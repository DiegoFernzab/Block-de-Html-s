# Notebook HTML

Drive multiusuario para alojar, ver, copiar y descargar archivos HTML (material de estudio: inglés, AWS, materias). Cada usuario solo ve sus propios archivos. React + Vite + Supabase (Auth + Storage), sin backend propio.

## Correr en local

```bash
npm install
cp .env.example .env   # y llenar las 2 variables (ver abajo)
npm run dev
```

## Configuración de Supabase (pasos manuales, una sola vez)

### 1. Crear el proyecto

En [supabase.com](https://supabase.com) crea un proyecto (free tier alcanza).

### 2. Tabla de metadatos + RLS (SQL Editor)

```sql
create table documents (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title        text not null,
  category     text not null default 'general'
               check (category in ('ingles','aws','materias','general')),
  storage_path text not null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

alter table documents enable row level security;

create policy "own_docs_select" on documents for select
  using (user_id = auth.uid());
create policy "own_docs_insert" on documents for insert
  with check (user_id = auth.uid());
create policy "own_docs_update" on documents for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own_docs_delete" on documents for delete
  using (user_id = auth.uid());
```

### 3. Bucket de Storage + RLS de archivos

1. En **Storage → New bucket** crea un bucket llamado `htmls`, **privado** (NO marcar "Public bucket").
2. En el SQL Editor corre las policies de `storage.objects`. Esta capa es **obligatoria**: es la que impide que un usuario lea los archivos de otro adivinando la ruta — las policies de la tabla `documents` NO protegen los archivos.

```sql
create policy "own_files_select" on storage.objects for select
  using (bucket_id = 'htmls' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own_files_insert" on storage.objects for insert
  with check (bucket_id = 'htmls' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own_files_update" on storage.objects for update
  using (bucket_id = 'htmls' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own_files_delete" on storage.objects for delete
  using (bucket_id = 'htmls' and (storage.foldername(name))[1] = auth.uid()::text);
```

### 4. Variables de entorno

En **Settings → API** copia la URL del proyecto y la **publishable key** a `.env`:

```
VITE_SUPABASE_URL=https://TU-PROYECTO.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

⚠️ La **secret key NO se usa en ningún lado**: ignora el RLS y rompería todo el aislamiento entre usuarios.

### 5. ⚠️ Cerrar el registro (después de que se registren los 4)

El formulario de registro queda abierto en la app. Una vez que las ~4 personas de confianza hayan creado su cuenta:

> **Authentication → Sign In / Providers → desactivar "Allow new users to sign up"**

Con eso nadie más puede registrarse (aunque el formulario siga visible, Supabase lo rechaza) y no te consumen quota de storage/MAU. Cero código extra: si algún día necesitas agregar a alguien, lo reactivas, se registra, y lo vuelves a apagar.

Opcional: en la misma sección puedes desactivar **"Confirm email"** para que tus 4 usuarios entren directo sin el correo de confirmación (siendo gente de confianza, es cómodo). Si lo dejas activo, la app muestra el aviso "revisa tu correo".

## Keep-alive (evitar la pausa del free tier)

Los proyectos free de Supabase se pausan tras 7 días sin actividad. El workflow [.github/workflows/keep-alive.yml](.github/workflows/keep-alive.yml) hace un ping cada 3 días. Para que funcione:

1. Sube el repo a GitHub.
2. En **Settings → Secrets and variables → Actions** del repo, crea dos secrets:
   - `SUPABASE_URL` → la URL del proyecto
   - `SUPABASE_PUBLISHABLE_KEY` → la publishable key

El ping devuelve `[]` (sin sesión el RLS no muestra filas), pero igual cuenta como actividad.

## Deploy en Cloudflare Pages

1. **Workers & Pages → Create → Pages → Connect to Git** y elige el repo.
2. Build settings:
   - Build command: `npm run build`
   - Build output directory: `dist`
3. En **Environment variables** agrega `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY`.

El archivo [public/_redirects](public/_redirects) ya deja el routing de la SPA funcionando (todas las rutas sirven `index.html`).

## Notas de diseño

- **Actualizar = sobrescribir**: re-subir escribe sobre el mismo `storage_path` con `upsert: true`. Sin versiones ni historial.
- **Borrado**: primero la fila de `documents`, después el archivo. Si el segundo paso falla queda un huérfano invisible de unos KB, nunca una tarjeta rota.
- **Renderizado vía Blob URL**: Supabase Storage sirve los `.html` como `text/plain` en su dominio (medida anti-phishing intencional, ver [supabase/storage#186](https://github.com/supabase/storage/issues/186)), así que la signed URL no se puede usar directo en el iframe. El visor baja el texto por la signed URL y lo renderiza con `URL.createObjectURL(new Blob([html], { type: 'text/html' }))`.
- **Iframe sandbox**: usa `allow-scripts allow-same-origin`. Esa combinación suele disparar alertas de seguridad, y con el Blob URL el HTML corre en el origen de la app — pero aquí es aceptable: cada usuario solo ve HTMLs que él mismo subió, así que el peor caso es atacarse a sí mismo.
- **Signed URLs** (1 h de vigencia) para leer el contenido; el bucket es privado y nunca se usa `getPublicUrl`.
