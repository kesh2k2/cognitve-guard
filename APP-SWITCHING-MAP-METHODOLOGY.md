# App Switching Map methodology

## Observation and coverage

Today, Week and Month read the same authorised Android range snapshot used by the existing switching analytics. The periods cover the current elapsed local day, seven local dates and thirty local dates respectively. Their measurements come from the completed records in each range.

The existing normaliser validates timestamps and session duration, handles duplicates and clipping, and detects overlap. The switching reducer compares consecutive sessions in chronological order. Both visits must qualify as completed, boundary-unclipped visits. Their gap must be observed and fall in the inclusive range 0–120 seconds. A transition qualifies as a quick switch when its gap is at most 30 seconds. Same-package returns create no graph edge. An overlapping dataset suppresses the switching measurements. Missing or insufficient history is represented separately from a recorded zero. Hourly and daily charts keep missing or unelapsed buckets distinct from observed zero buckets. Existing minimum coverage and sample rules continue to govern analytics that require sufficient evidence.

## Weighted directed graph

The explorer indexes the apps and canonical pairs already assembled by `buildSwitchingAnalytics`. A vertex is a package with at least one eligible switch. For packages `a` and `b`, the pair key is the JSON array of the two package names in lexicographical order. The pair holds two directed weights, `a → b` and `b → a`, along with equivalent quick-direction counters. A positive directional weight represents an observed directed edge. The canvas usually draws both directions on a single curved line.

| Measurement | Calculation |
| --- | --- |
| Pair total | `N(a,b) = count(a → b) + count(b → a)` |
| Quick switches | `Q(a,b) = quick(a → b) + quick(b → a)`, with `0 ≤ Q(a,b) ≤ N(a,b)` |
| Period total | `T = sum of N(a,b) over all distinct pairs` |
| Incoming to app `v` | `I(v) = sum of count(u → v) over connected packages u` |
| Outgoing from app `v` | `O(v) = sum of count(v → u) over connected packages u` |
| Incident count | `I(v) + O(v)`. The sum over all apps is `2T`. Total incoming and total outgoing each equal `T`. |
| Distinct neighbours | Number of canonical pairs incident to the package |
| Leading origin or destination | Highest observed directional count. Package order resolves ties. |
| App quick incident count | Sum of quick counts on that app’s incident pairs |
| Pair share | `N(a,b) / T` for the complete observed period, even with filters applied |
| Average pair gap | Sum of eligible gap milliseconds divided by `N(a,b)` |
| Hour, date and recorded history | Existing pair evidence keyed by the destination visit’s local hour and date |

The graph keeps references to the original pair objects, including their history. Package IDs join to names and icons from the authorised metadata cache, with historical snapshot names or package names as fallbacks. The existing icon component shows an initial if an icon is unavailable.

## Modes, search and filters

Top Connections keeps the compact four- or six-app layout and existing rankings. All Connections keeps every observed pair and endpoint. Its map and paginated list share the same active subset. The complete graph totals remain visible during filtering. The Dashboard continues to show its lightweight Today preview and opens the switching screen through the existing route.

The search index includes every vertex. Names use case-insensitive substring matching, and results display their package IDs so duplicate names remain distinguishable. Selecting a result focuses its node and highlights its neighbours. If filters hide the result or scope the view to another app, the explorer clears them and displays a message.

All and app focus use pair totals. Quick Switches uses quick directional counts and their sum. Incoming and Outgoing use only the recorded direction relative to the explicitly selected app. The minimum applies to the displayed measurement for each pair. The filtered switch total sums its displayed weights. The complete-list rows retain period totals, direction counts, quick counts and the share denominator. Rows show the filtered directions when the current measurement differs. Sorting uses total count, quick count or the two display names. Package-pair identity resolves ties.

## Layout and visual scaling

The explorer finds connected components with breadth-first traversal from the highest-degree unvisited app. Neighbours are visited by descending degree with package IDs breaking ties. The traversal places nearby discoveries on serpentine rows within each component. Components are packed onto shelves with 124 × 104 logical-unit grid spacing and a further 42 units between component regions. A wider aspect template is used at a window width of 600 or more. A stable pair-ID hash chooses the direction and size of a bounded perpendicular bend for each quadratic Bézier curve.

Positions depend on connectivity and package identity. Switching volumes influence node sizes, line widths and label priority. The cache holds one topology and aspect combination for the current explorer. Count-only refreshes reuse its positions and curves. Adding or removing recorded pairs can rearrange a component. Spatial proximity is a layout decision for readability. It carries no behavioural, psychological or clinical interpretation.

- A node’s radius is `17 + 10 × √(incident count / maximum period incident count)` logical units.
- A line’s width is `1.25 + 0.5 × round(9 × √(displayed weight / maximum displayed weight))` logical units. The square root keeps weak lines visible when counts vary greatly. Half-unit steps allow multiple edges to share one SVG path per width and emphasis.
- Stronger connections receive priority when count labels compete for space. Labels use a limited set of candidate positions along each curve and are simplified at low zoom. Selected connections receive a count label and arrowheads for positive measured directions. Text and directional counts remain available in the list and details.

## Navigation, rendering and invalidation

The camera stores world centre `c` and zoom `s` with the viewport midpoint `m`. For a world coordinate `p`, its screen pixel coordinate is `(p − c) × s + m`. The inverse is `c + (screen − m) / s`. During a pinch, the world point beneath the initial finger midpoint is anchored to the moving midpoint. Pan and zoom update animated translations and scale using the React Native responder. Input that crosses the drag threshold or includes multiple touches suppresses tap selection. Camera bounds keep the view recoverable. The minimum is 75% of the full-graph fit scale, fit is capped at 1.25 and interactive zoom is capped at 2.6. Fit Map frames the shown subset. Reset View restores the complete-graph starting camera and preserves the active filter.

The modal shares the current snapshot, selection, filter state and camera with the inline view. Android back closes the modal. The modal uses safe-area insets. Search, lists and selected-app or pair cards provide text-based access to the same evidence. The map uses no continuous simulation or looping animation.

The metadata reader uses the existing 32-item batch and native cache. The explorer keeps only authorised in-memory results for its lifetime. View and usage metadata are guarded by snapshot generation and permission or history revisions. Invalidation hides the graph and closes its modal. The normal focused refresh requests current authorised data. An older range read or metadata batch cannot publish after a generation change. All data processing is local.

The canvas culls scene elements by visible bounds and overscan. It coalesces edges into SVG paths by width and emphasis. The Android SVG raster is sized to the viewport plus at most 72 logical units of overscan per side, independent of the world extent. During gestures the existing buffer moves and scales. Coarse camera changes refresh the visible buffer. The app and pair lists render six rows per page.

## Complexity and practical limits

For `V` connected packages, `E` canonical pairs and maximum degree `Δ`, graph indexing is bounded by `O(V + E log E + E log Δ)` including the sorted topology key and leading-direction ordering. Layout after indexing uses `O(V log V + E log Δ)` time and `O(V + E)` additional storage. The working adjacency lists are temporary. Filtering scans at most `E` pairs plus the sort of matching pairs. App-scoped filters scan the selected app’s neighbours. Search scans `V` folded names per query. Each map tap or coarse render update can scan the edge bounds. A tap measures up to eight segments of each candidate curve. Label placement checks candidate bounds against visible icons and previously placed labels. Gesture transforms between those updates have constant cost and do not invoke analytics or layout.

Dense graphs can show crossing curves and can make precise touch selection ambiguous. Zoom, app focus and the complete list provide access to every pair. There is no fixed node or pair cap. Very large networks need more index, path and metadata memory, and can take longer to draw. Desktop benchmarks measure the graph projection and layout only. Android frame timing, peak memory, screen-reader traversal and touch handling require physical-device verification.
