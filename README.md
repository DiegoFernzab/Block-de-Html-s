# Notebook HTML

Drive multiusuario para alojar, ver, copiar y descargar archivos HTML (material de estudio: inglés, AWS, materias). Cada usuario solo ve sus propios archivos. React + Vite + Supabase (Auth + Storage), sin backend propio.

## Correr en local

```bash
npm install
cp .env.example .env   # y llenar las variables (ver abajo)
npm run dev            # app en :5173
npm run dev:viewer     # shell del visor en :5174 (otro puerto = otro origen)
```

Hacen falta los dos procesos corriendo en paralelo (dos terminales): el visor de documentos vive en un origen separado a propósito (ver [Visor en origen separado](#visor-en-origen-separado-viewer-shell) más abajo), y en local eso se logra con un puerto distinto.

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

**Migración — posición de lectura** (agregada para recordar el scroll por documento):

```sql
alter table documents add column scroll_position float8;
```

Es un ratio 0-1, nullable, sin RLS extra (ya cubierta por `own_docs_update`). Hoy es una columna en `documents`, o sea la posición es por-archivo, no por-usuario — correcto mientras cada archivo solo lo ve su dueño. Si en el futuro se habilita compartir documentos entre usuarios, esto hay que moverlo a una tabla aparte (`reading_position(user_id, document_id, ratio)`), porque dos usuarios viendo el mismo archivo no deberían pisarse la posición de lectura.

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

## Visor en origen separado (viewer-shell)

Los documentos HTML no se renderizan en el mismo origen que la app: viven en un segundo proyecto de Cloudflare Pages (mismo repo, carpeta [viewer-shell/](viewer-shell/)), servido en su propio subdominio. Es la misma técnica que usan CodePen/JSFiddle para sus iframes de resultado, y por la misma razón: así un HTML con `allow-same-origin` no puede tocar el `localStorage` de la app (donde vive el token de sesión de Supabase).

**Cómo funciona**: el iframe del visor apunta siempre a `viewer-shell/shell.html` (un archivo estático de ~25 líneas, sin build, sin dependencias). La app le manda el HTML del documento por `postMessage` una vez que el shell avisa que está listo; el shell valida el origen del mensaje contra una lista fija adentro del propio archivo antes de escribirlo con `document.write`. Todo el detalle de mensajes está comentado en `src/pages/Viewer.tsx` y `viewer-shell/shell.html`.

**Deploy del segundo proyecto:**

1. **Workers & Pages → Create → Pages → Connect to Git** → mismo repo.
2. Build settings:
   - Build command: (vacío / ninguno)
   - Build output directory: `viewer-shell`
3. Anotá la URL que le asigna Cloudflare (ej. `notebook-viewer.pages.dev`) — no hace falta dominio propio, un subdominio de `.pages.dev` ya es un origen distinto de verdad.
4. Abrí `viewer-shell/shell.html` y actualizá `ALLOWED_APP_ORIGINS` con la URL real de la app (el otro proyecto de Cloudflare Pages).

**Variable de entorno de la app:** `VITE_VIEWER_ORIGIN` con la URL del proyecto de arriba (ver `.env.example`).

⚠️ **Si el día de mañana conectás un dominio propio**, cambiar de subdominios `.pages.dev` a `viewer.tudominio.com` es editar dos strings: `ALLOWED_APP_ORIGINS` en `shell.html` y `VITE_VIEWER_ORIGIN` en las env vars de Cloudflare Pages. Nada más depende de esto.

⚠️ **Todos los documentos comparten el origen del visor entre sí.** El shell es un único origen para todos los HTMLs de todos los usuarios — eso significa que un documento puede leer el `localStorage` que haya dejado *otro* documento ahí, incluido uno de otro usuario si ambos lo abrieron en el mismo navegador/dispositivo. Es el mismo trade-off que tiene CodePen (todos los "pens" de todos los usuarios comparten el origen de resultado). Es aceptable para este Drive (nadie guarda ahí nada más sensible que progreso de estudio), pero quede escrito: no es aislamiento por-usuario, es aislamiento del-visor-contra-la-app.

## Deploy en Cloudflare Pages (app)

1. **Workers & Pages → Create → Pages → Connect to Git** y elige el repo.
2. Build settings:
   - Build command: `npm run build`
   - Build output directory: `dist`
3. En **Environment variables** agrega `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` y `VITE_VIEWER_ORIGIN` (la URL del proyecto del visor, ver arriba).

El archivo [public/_redirects](public/_redirects) ya deja el routing de la SPA funcionando (todas las rutas sirven `index.html`).

## Notas de diseño

- **Actualizar = sobrescribir**: re-subir escribe sobre el mismo `storage_path` con `upsert: true`. Sin versiones ni historial.
- **Borrado**: primero la fila de `documents`, después el archivo. Si el segundo paso falla queda un huérfano invisible de unos KB, nunca una tarjeta rota.
- **Renderizado cross-origin**: Supabase Storage sirve los `.html` como `text/plain` en su dominio (medida anti-phishing intencional, ver [supabase/storage#186](https://github.com/supabase/storage/issues/186)), así que la signed URL no se puede usar directo en ningún iframe. El visor baja el texto y se lo manda por `postMessage` al shell (ver [Visor en origen separado](#visor-en-origen-separado-viewer-shell)), que lo escribe en su propio documento con `document.write`.
- **Iframe sandbox**: `allow-scripts allow-same-origin allow-popups allow-forms`. Esta combinación suele disparar alertas de seguridad porque, si el iframe compartiera origen con la app, anularía el sandbox por completo. Acá no lo hace: el shell corre en su propio origen (`VITE_VIEWER_ORIGIN`), así que `allow-same-origin` le da al documento el origen *del visor* — inofensivo, no tiene nada sensible — y de paso permite que los notebooks usen su propio `localStorage` (necesario: algunas herramientas de estudio guardan progreso ahí) y hagan `fetch` a signed URLs de Storage sin restricciones de sandbox. Verificado en la práctica (con código real corriendo dentro del iframe, no por inspección): `location.origin` adentro del doc es el del visor, no el de la app, y no puede ver la key de sesión de Supabase.
- **Sin sanitización (DOMPurify) del HTML subido**: se evaluó y se descartó a propósito. DOMPurify por defecto elimina `<script>` y atributos `onX`, lo que rompería cualquier notebook interactivo (el caso de uso principal de la app). El aislamiento real lo da el origen separado del visor, no la sanitización.
- **Comunicación con el iframe**: todo pasa por `postMessage` con `targetOrigin` explícito en ambas direcciones (nunca `'*'`) — necesario de cualquier forma porque ahora es genuinamente cross-origin. El protocolo (`shell:ready` → `shell:load` → `viewer:contentReady` → scroll/progreso/índice) vive en `src/lib/bridgeScript.ts` (lado documento) y `src/pages/Viewer.tsx` (lado app).
- **Signed URLs** (1 h de vigencia) para leer el contenido; el bucket es privado y nunca se usa `getPublicUrl`.
