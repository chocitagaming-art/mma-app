# Fixtures

Datos reales congelados, para tests que no tocan la red ni la base.

Convención (la que ya seguía `predict-response.json`): **copia fiel de lo que
el código recibe en producción**, no la forma cruda de la tabla. Se importan
con `import x from "@/lib/__fixtures__/…json"` (ver
`src/lib/prediction-contract.test.ts:17`).

| Fichero | Qué es |
|---|---|
| `predict-response.json` | Respuesta del servicio de predicción, byte a byte |
| `grip-live-*.json` | Series de muestras del directo para T3 (variante B del reparto de agarre) |
| `ufc-tv-2026-09-28.json` | Vídeos de los canales UFC y UFC Español (videos.list) + los eventos de esas semanas, para UFC TV |
| `rankings-meta-2026-12-12.json` | El ranking «Meta» de ufc.com del 12-dic (176 filas, 11 divisiones) con la forma de la tabla `rankings_meta` (migración 040) y los `fighter_id` resueltos contra la base. Lo usa el modo enlatado de `queries/rankings-meta.ts` (EN_VIVO_FIXTURE=1 + cookie `ranking_meta_fixture=1`): aquí, a propósito, filas de la tabla y no la salida del código, porque la consulta de verdad corre sobre ellas |
| `en-vivo-estados.ts` | Los estados de /en-vivo con datos fijos (`combate`, `previa`, `sin`, `sellando`) para el modo `EN_VIVO_FIXTURE` y la e2e `directo-sin-recarga` |

---

## `grip-live-<fight_id>.json` — series del directo

**Forma:** `FightTimelineSample[]` (`src/lib/fight-timeline.ts:24-31`), es decir
**la salida** de `getFightSampleSeries` (`src/lib/queries/live.ts:138-168`) para
ese `fight_id`, ya pasada por `mapFightTimelineSample`. Claves en *camelCase*,
`byFighter` indexado por `fighter_id` en texto y con las 15 claves compactas de
`LiveStatValues` (`src/lib/live-stats.ts:16-32`).

Se usan así:

```ts
import samples from "@/lib/__fixtures__/grip-live-14232.json";
import type { FightTimelineSample } from "@/lib/fight-timeline";

const series = samples as FightTimelineSample[];
```

Detalles que NO hay que "arreglar" al leerlas:

- `displayClock` vale `"-"` (no `null`) en los descansos: `mapFightTimelineSample`
  solo anula la cadena vacía, y `"-".trim()` es verdadero.
- `sampledAt` es el `timestamptz::text` de Postgres tal cual
  (`"2026-08-08 22:22:22.354888+00"`), porque la query pide `sampled_at::text`.
- El orden es el de la query: `sampled_at ASC, id ASC`.
- Ninguna fila se pierde en el mapeo: las 42 filas de 14232 son 42 muestras.

### Consulta exacta que las generó

Fecha de extracción: **2026-08-15**. Base: Neon (`DATABASE_URL` de
`mma-ingesta/.env`), tabla `live_fight_stat_samples` (migración 024). Solo
lectura.

```sql
-- psql "$DATABASE_URL" -At -v fid=14232 -f grip-fixture.sql
--   | node -e "…JSON.stringify(JSON.parse(entrada), null, 2)…"
SELECT json_agg(
         json_build_object(
           'state',        s.state,
           'statusName',   s.status_name,
           'period',       s.period,
           'displayClock', CASE WHEN btrim(coalesce(s.display_clock, '')) = ''
                                THEN NULL ELSE s.display_clock END,
           'byFighter',    (
             SELECT json_object_agg(e.k, json_build_object(
                      'kd',   (e.v->>'kd')::int,
                      'tsl',  (e.v->>'tsl')::int,
                      'tsa',  (e.v->>'tsa')::int,
                      'ssl',  (e.v->>'ssl')::int,
                      'ssa',  (e.v->>'ssa')::int,
                      'hl',   (e.v->>'hl')::int,
                      'ha',   (e.v->>'ha')::int,
                      'bl',   (e.v->>'bl')::int,
                      'ba',   (e.v->>'ba')::int,
                      'll',   (e.v->>'ll')::int,
                      'la',   (e.v->>'la')::int,
                      'tdl',  (e.v->>'tdl')::int,
                      'tda',  (e.v->>'tda')::int,
                      'sub',  (e.v->>'sub')::int,
                      'ctrl', (e.v->>'ctrl')::int
                    ) ORDER BY e.k::bigint)
             FROM jsonb_each(s.stats) AS e(k, v)
           ),
           'sampledAt',    s.sampled_at::text
         )
         ORDER BY s.sampled_at ASC, s.id ASC
       )
FROM live_fight_stat_samples s
WHERE s.fight_id = :fid;
```

Comprobado (2026-08-15) contra el camino real: mapear las filas crudas con
`mapFightTimelineSample` y serializar da **exactamente** el contenido de cada
fichero, en los **ocho** combates, sin perder ni una fila en el mapeo. La fixture
la escribió SQL y la comprobación la hizo el mapeador de producción: no es la
misma fórmula verificándose a sí misma.

Las tres últimas (`12875`, `12877`, `14493`) se añadieron en la sesión 9, al
escribir T3. Motivo: son los otros tres combates a los que les falta el ancla de
R1 —los cuatro son 12875, 12877, 12880 y 14493, no solo 12880— y sin ellos el
peor error de la variante ingenua quedaba cubierto por un único caso.

### Qué combate cubre qué

`ctrl` en segundos, rojo/azul. Las columnas del acta salen de otra fuente
(`fight_stats_rounds`, acta de ufcstats), nunca de estas muestras:

```sql
SELECT r.fight_id, r.fighter_id, r.round, r.control_time_seconds
FROM fight_stats_rounds r
WHERE r.fight_id IN (14232, 12872, 14022, 12880, 12873, 12875, 12877, 14493)
ORDER BY r.fight_id, r.fighter_id, r.round;
```

| Fichero | Muestras | Rojo / Azul | Acta por asalto | Para qué |
|---|---|---|---|---|
| `grip-live-14232.json` | 42 | 7245 Sousa / 9109 Miranda | 64/147 · 57/31 · 48/53 | El combate del maquetado (U-DEC, 3 asaltos). Anclas en los índices 12, 26 y 41 |
| `grip-live-12872.json` | 41 | 6254 Aliev / 6958 Davis | 269/18 · 249/0 · 227/18 | El ancla de R3 es `state:"post"` **con `displayClock:"-"`**: filtrar por estado y filtrar por reloj borran la misma fila. Anclas 13, 25, 40 |
| `grip-live-14022.json` | 39 | 6455 Gibson / 9099 Hussein | 66/62 · 0/284 · 10/121 | La `post` final **corrige a la baja** el `ctrl` del azul (469 → 467). Anclas 14, 28, 38 |
| `grip-live-12880.json` | 1 | 7184 Buzukja / 6243 Grad | 0/164 · 0/100 | Muestra única con `period: 2`: **R1 no tiene ancla**. Repartir por diferencias le daría a R2 los 264 s enteros; el acta dice 100 |
| `grip-live-12873.json` | 1 | 6290 Medic / 6930 Rodriguez | 4/0 | Control positivo del caso anterior: muestra única con `period: 1`, aquí el asalto **sí** es medible (4/0 = acta) |
| `grip-live-12877.json` | 1 | 6348 Klein / 6970 Musayev | 0/20 · 0/42 | Falta el ancla de R1 **con el error pequeño** (+20 s). El tamaño del fallo no decide si es un fallo: si solo se prueba con 12880 (+164 s), un umbral de tolerancia mal puesto deja pasar este |
| `grip-live-14493.json` | 1 | 9103 Nikolic / 9021 Vologdin | 28/62 · 41/4 · 176/5 | Falta el ancla de R1 y **se pasan LOS DOS lados** (+69 rojo, +66 azul). Además el `fighter_id` del azul es **menor** que el del rojo, así que delata a quien tome «el primero de `byFighter`» por la esquina roja |
| `grip-live-12875.json` | 1 | 6343 Rakic / 7053 Tybura | 0/0 · 0/0 · 191/0 | 🪤 **EL FALSO NEGATIVO PERFECTO.** También le falta el ancla de R1, pero su acta es 0 en los dos primeros asaltos, así que la regla equivocada —darle el acumulado entero al asalto de la muestra— **acierta por casualidad**. Está aquí para que nadie lo use como prueba de nada |

### Anclas (última muestra de cada `period`)

| Combate | R1 | R2 | R3 |
|---|---|---|---|
| 14232 | idx 12 · `in` · END_OF_ROUND · `"-"` · 64/147 | idx 26 · `in` · END_OF_ROUND · `"-"` · 121/178 | idx 41 · `post` · FINAL · `"5:00"` · 169/231 |
| 12872 | idx 13 · `in` · END_OF_ROUND · `"-"` · 269/18 | idx 25 · `in` · END_OF_ROUND · `"-"` · 518/18 | idx 40 · `post` · FINAL · `"-"` · 745/36 |
| 14022 | idx 14 · `in` · END_OF_ROUND · `"-"` · 66/62 | idx 28 · `in` · END_OF_ROUND · `"-"` · 66/346 | idx 38 · `post` · FINAL · `"1:51"` · 76/467 |

Los tres reproducen su acta exactamente restando acumulados entre anclas
consecutivas. Por eso el acta sirve de oráculo del test: es un número que la
fórmula bajo prueba no ha calculado.

### Por qué la serie entera y no solo las filas ancla

Con una sola fila por asalto, "la última", "la primera" y "la de mayor tiempo
transcurrido" son la misma fila, así que un test montado sobre las 3 anclas de
14232 da **verde** con la regla equivocada. Medido sobre estas fixtures
(2026-08-15), con la regla "me quedo con la última muestra que tenga reloj y,
si un asalto se queda sin ninguna, uso la última igualmente":

- sobre las 3 filas ancla → `64/147 · 57/31 · 48/53`, **verde**;
- sobre las 42 muestras reales → `61/149 · 58/29 · 50/53`, falla contra el acta.

Y al revés: 14232 completo **no** distingue el filtro por `state` (su `post`
final repite el `ctrl` de la muestra anterior, 169/231). Ese medio invariante lo
cazan 12872 (227/18 → 226/17), 14022 (10/121 → 10/123) y 12873/12880, donde
quitar las `post` deja el combate entero sin ninguna muestra.

---

## `ufc-tv-2026-09-28.json` — lo que emitían los canales de la UFC

La usa `src/lib/ufc-tv.test.ts` para probar la clasificación de UFC TV (qué
directo es la velada, qué es un directo de peleas y qué no se enseña) y el
bucle de peleas completas, con títulos reales y no inventados.

**Forma:**

```ts
{
  measuredAt: "2026-09-28T19:20:00Z",
  source: "…",
  channels: { ufc: YouTubeVideoItem[], "ufc-es": YouTubeVideoItem[] },
  events: UfcTvEvent & { id: number }[],
}
```

- `channels.*` son elementos de **videos.list** tal cual los devuelve la API
  (`part=snippet,liveStreamingDetails,contentDetails,status`), recortados a los
  campos que lee `toLiveCandidate` (`src/lib/ufc-tv.ts`): `id`,
  `snippet.{title,publishedAt,liveBroadcastContent}`,
  `liveStreamingDetails.{scheduledStartTime,actualStartTime,actualEndTime}`,
  `contentDetails.{duration,regionRestriction}` y `status.embeddable`. Las
  listas de `regionRestriction` van **enteras**, sin resumir.
- `events` son las filas de `events` con los horarios como `timestamptz::text`
  (`"2026-09-27 00:00:00+00"`), que es como llegan a `getEventDetail` y a
  `getNextEventHero`.

**Cómo se generó** (2026-09-28, ~19:20Z, solo lectura):

1. Las 600 últimas subidas de cada canal: `playlistItems` sobre
   `UUvgfXK4nTYKudb0rFR6noLA` (UFC) y `UUYXJFtx4SUkrb2p_8mhLPzQ` (UFC Español),
   12 páginas de 50, y `videos.list` por lotes de 50 con las cuatro `part`.
   24 + 24 = 48 unidades de cuota.
2. Se conservan: **todos** los de título de pelea (`full fight`, `pelea gratis`,
   `marathon`/`maratón`, `evento completo`, `greatest`, `knockout`, `prelims`,
   `previa`…) y, de los que traen `liveStreamingDetails`, los publicados desde el
   1-ago-2026 (el primer evento de la lista). Los estrenos anteriores de UFC
   Español son promos de 2-5 min y solo inflaban el fichero (pasaba de 200 KB).
   Queda en **263 vídeos** (91 + 172) y ~135 KB.
3. Los eventos, del 1063 (UFC Belgrade, 1-ago) al 1098 (10-oct).

Lo que **no** trae: `contentDetails.contentRating`. La API lo devuelve con
`part=contentDetails`, pero el script de extracción no lo guardó, así que la fixture no sabe qué vídeos tienen restricción de edad; ese caso se
prueba con un candidato modificado a mano en el test (`ageRestricted: true`).

Detalles que NO hay que "arreglar" al leerla:

- `z1PhY6ix2XY` («GREATEST UFC RISING STARS | UFC 332») está **en directo**
  (`liveBroadcastContent: "live"`, `duration: "P0D"`, sin `actualEndTime`): era
  el directo en el aire al medir, y el test lo usa tal cual.
- Los demás directos ya acabaron (llevan `actualEndTime` y su duración real).
  Para probarlos «en el aire» el test los reproduce (`enDirecto`, `enEstreno`):
  les quita el final y, si era un directo de verdad, les pone `P0D`.
- `uXf5Da2QkR8` y `AWfWwkQz0yc` son ruedas de prensa **programadas**
  (`upcoming`): tienen que quedar fuera.

---

## `en-vivo-estados.ts` — /en-vivo sin velada en directo

No es JSON: es una función, `enVivoFixtureSnapshot(estado, now)`, que devuelve un
`LiveSnapshot` (`src/lib/live-snapshot.ts`), es decir **lo mismo que devuelven**
`getLiveEventCandidate`, `getEventDetail`, `getEventWeighIns`,
`getLiveFightStats` y `getFightSampleSeries` juntos. Es función porque los
horarios van **relativos a `now`**: la fase (`pre`/`live`) sale igual el día que
se ejecute.

**Cómo se enciende:** el servidor arranca con `EN_VIVO_FIXTURE=1` y cada
petición elige el estado con la cookie `en_vivo_fixture=combate|previa|sin|sellando`
(Playwright: `context.addCookies`). Sin la variable, con un valor de cookie
desconocido o con `VERCEL_ENV=production`, es el camino real. La página marca el
estado servido con `data-en-vivo-fixture="…"`: una e2e que no lo encuentre debe
**fallar**, no saltarse.

| Estado | Qué trae |
|---|---|
| `sin` | Ningún evento (`candidate: null`) |
| `previa` | Fase `pre`: el primer tramo dentro de 3 h, nadie con resultado |
| `combate` | Fase `live`: preliminares tempranas resueltas (12872, 14022), **14232 en curso** (asalto 2, muestra 20 de su serie real) y el estelar dentro de 1 h |
| `sellando` | Igual, pero la `post` de 14232 llegó hace 1 min y aún no hay ganador ni método → «Sellando» |

Detalles que NO hay que "arreglar":

- Luchadores e ids de combate son **reales** (los de `grip-live-*.json`; a 12880
  solo se le conocen los apellidos, Buzukja y Grad). La **cartelera es un
  montaje** (esos cinco combates no fueron una velada), y **récords y cuotas son
  ilustrativos**. Por eso el nombre del evento lleva «(datos de prueba)».
- Las muestras de 14232 son la serie real de `grip-live-14232.json` **desplazada
  en el tiempo** (la última, 10 s antes de `now` en `combate`; 1 min en
  `sellando`), no inventadas.
- El vídeo va «escrito a mano» (`liveVideoId` = un id real del bucle enlatado de
  UFC TV) para que no haya detección en YouTube; la e2e lo sustituye por el stub
  de `e2e/helpers.ts`.
