# 01 — Intake playbook (narrow the search before searching)

> Loaded in **Phase 1**. "Design trends" is not a searchable question; "navigation and onboarding in
> consumer fintech apps on iOS, for a product that must last three years" is. This playbook turns the
> user's first prompt into that second sentence with as few questions as possible.

## Step 1 — Read the prompt first
Fill this table from what the user already said (and, when a file is open, from the file). Ask about
a row only if it is empty **and** it would change where you search.

| Field | What it decides | Typical values |
|---|---|---|
| `artifact` | which sources and which pattern vocabulary | mobile-app · web-app · dashboard · landing · marketing-site · ecommerce · deck · other |
| `platform` | which official guidance applies | ios · android · cross-platform · web-desktop · web-responsive · slides |
| `sector` | which galleries filters and competitors | fintech · health · developer tools · education · retail · media · climate · AI product… |
| `audience` | density, tone, risk tolerance | consumers / professionals; age band; expert or first-time |
| `ambition` | which lifecycle stages are eligible | `conventional` (feel familiar and safe) · `current` (feel of this year) · `leading-edge` (ahead of the category) |
| `lifespan` | how much fashion the design can afford | `campaign` (weeks–months) · `product` (a cycle) · `foundation` (a multi-year system) |
| `axes` | what to look at | layout · color · type · imagery · components · interaction · content |
| `fixed` | what research must not reopen | brand colors, typeface, an existing design system, legal constraints |
| `references` | taste anchors | links or screenshots the user likes or dislikes — and what about them |

Defaults when the user does not care: `ambition = current`, `lifespan = product`, axes = the three
that matter most for the artifact (below).

## Step 2 — Ask at most four questions, in the user's language
One message, short options, a default marked. Never ask what the prompt answered. Pick from the
artifact's row; drop any question the file or the brief settles.

**Always worth asking when unknown** (they change the verdicts, not just the search):
1. **Ambition** — EN: *"How far should it go: familiar and safe, clearly of this year, or ahead of the
   category?"* · ES: *"¿Hasta dónde quieres llegar: familiar y seguro, claramente de este año, o por
   delante de la categoría?"*
2. **Fixed points** — EN: *"What is already decided and should not be reopened (brand colors, typeface,
   an existing system)?"* · ES: *"¿Qué está ya decidido y no debo reabrir (colores de marca, tipografía,
   un sistema existente)?"*

**By artifact** — choose up to two:

| Artifact | Ask (EN / ES) | Default axes |
|---|---|---|
| **mobile-app** | *Platform — iOS, Android or both?* / *¿Plataforma: iOS, Android o ambas?* · *Which moments matter most — onboarding, home, a core task, paywall?* / *¿Qué momentos importan más: onboarding, inicio, una tarea clave, el paywall?* · *Native feel, or one brand look across platforms?* / *¿Sensación nativa, o una misma marca en todas las plataformas?* | components, interaction, layout |
| **web-app / SaaS** | *Who uses it and how long per day — occasional, or all day at a desk?* / *¿Quién lo usa y cuánto al día: de vez en cuando o toda la jornada?* · *Which surface — app shell and navigation, tables and data, settings, empty states?* / *¿Qué superficie: estructura y navegación, tablas y datos, ajustes, estados vacíos?* | layout, components, type |
| **dashboard** | *What decision does the reader make from it, and how often do they look?* / *¿Qué decisión toma quien lo mira, y cada cuánto lo consulta?* · *Dense and analytical, or a few headline numbers?* / *¿Denso y analítico, o pocas cifras destacadas?* | layout, components, color |
| **landing / marketing-site** | *What should a visitor do — sign up, book a demo, buy, understand?* / *¿Qué debe hacer la visita: registrarse, pedir una demo, comprar, entender?* · *Which companies or sites feel close to what you want — and which feel wrong?* / *¿Qué empresas o webs se parecen a lo que buscas, y cuáles no?* · *Is there real product UI or photography to show, or must the page work without imagery?* / *¿Hay interfaz real o fotografía que enseñar, o tiene que funcionar sin imágenes?* | layout, type, imagery |
| **ecommerce** | *What is sold and at what price point — impulse, considered, luxury?* / *¿Qué se vende y en qué rango: impulso, compra meditada, lujo?* · *Which page — home, listing, product, cart and checkout?* / *¿Qué página: inicio, listado, producto, carrito y pago?* | layout, imagery, components |
| **deck** | *Who is in the room and what is the occasion — investors, a sales call, a conference?* / *¿Quién lo va a ver y en qué ocasión: inversores, una venta, una conferencia?* · *Presented live or read alone?* / *¿Se presenta en directo o se lee a solas?* | layout, type, color |
| **other / unclear** | *What is the thing, in one sentence, and where will people see it?* / *¿Qué es, en una frase, y dónde lo va a ver la gente?* | layout, type, color |

**Only when the prompt hints at it:**
- A style word with many meanings ("futuristic", "minimal", "premium", "playful", "brutalist") → ask
  for one reference or one adjective pair: EN *"'Futuristic' as in dark and technical, or light and
  optimistic?"* / ES *"¿'Futurista' en el sentido de oscuro y técnico, o de luminoso y optimista?"*
  A style word is a search term, not a decision; research still checks where that style is in its
  lifecycle.
- A competitor is named → EN *"Should it sit close to them, or deliberately apart?"* / ES *"¿Debe
  parecerse a ellos o diferenciarse a propósito?"*
- Motion or 3D is mentioned → say now that Penpot designs are static: those findings become handoff
  notes, not designed screens.

## Step 3 — Build the segment and its key
```
segment = { artifact, platform, sector, audience, ambition, lifespan, axes }
segmentKey = [artifact, platform, sector].filter(Boolean).join(".")      // "mobile-app.ios.fintech"
```
Lowercase, kebab-case inside each part, no client or product names — the key is stored in the file
and reused in queries.

## Step 4 — Present the research plan (checkpoint)
```
Trend research plan — {today}
- Segment: consumer fintech mobile app, iOS first · audience: first-time investors, 20–35
- Ambition: current · lifespan: product · fixed: brand green, existing type tokens
- Axes: components (navigation, cards), interaction (onboarding), layout (home)
- Where I will look: 4 pattern libraries of shipped apps, the platform's current guidelines,
  2 teardown sites, then 2 editorial sources for leads   (shared/trends/sources.json v…)
- Budget: about 10–14 searches and page reads; I stop there and report gaps
- You will get: 5–9 trends with links and dates, at most 3 proposed for adoption, each with a reason
```
A cached brief for this key that is still fresh → offer it first, with its date.

## How the answers change the research
- `ambition = conventional` → weight official guidance and category leaders; `emerging` trends are
  watched, not used.
- `ambition = leading-edge` → start from award sites and studios; accept `emerging` with moderate
  evidence; still at most three.
- `lifespan = foundation` → prefer conventions over fashion; a fashion trend must survive the question
  "will this look dated in two years?" in the reason line.
- `lifespan = campaign` → fashion is affordable; say so.
- `fixed` includes color or type → drop that axis from the search; do not research what cannot change.
- An existing design system in the file → research is about *layout, components and content*, and any
  token-level finding is a proposal for `penpot-foundations`.
