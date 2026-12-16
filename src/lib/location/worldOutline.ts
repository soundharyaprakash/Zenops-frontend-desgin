/**
 * Simplified continent & India SVG paths for equirectangular 360x180 world viewBox.
 * Coordinates map directly via x = lng + 180, y = 90 - lat.
 */
export const WORLD_CONTINENT_PATHS: readonly string[] = [
  // North America + Central America
  "M 12 24 L 44 18 L 78 20 L 106 28 L 126 38 L 118 48 L 106 52 L 99 61 L 84 65 L 78 74 L 92 80 L 76 82 L 66 70 L 54 58 L 48 45 L 28 38 Z",
  // Greenland
  "M 124 10 L 154 8 L 160 22 L 138 30 L 122 22 Z",
  // South America
  "M 100 82 L 116 80 L 144 92 L 146 106 L 132 122 L 116 142 L 108 144 L 104 126 L 98 104 L 96 90 Z",
  // Europe + UK
  "M 168 38 L 176 32 L 188 24 L 208 22 L 218 32 L 212 44 L 198 48 L 188 52 L 174 50 L 168 44 Z M 169 36 L 175 34 L 177 41 L 170 42 Z",
  // Africa
  "M 164 56 L 186 53 L 212 58 L 228 76 L 224 94 L 212 118 L 198 124 L 188 106 L 178 88 L 163 74 Z",
  // Middle East + Asia (including India peninsula)
  "M 214 48 L 222 30 L 260 20 L 315 20 L 348 26 L 336 42 L 320 52 L 306 60 L 296 72 L 284 78 L 274 70 L 264 68 L 258 82 L 252 72 L 244 64 L 232 68 L 218 66 Z",
  // Japan
  "M 316 48 L 323 44 L 326 54 L 318 58 Z",
  // Southeast Asia / Indonesia archipelago
  "M 278 82 L 294 84 L 304 92 L 286 94 Z",
  // Australia
  "M 294 108 L 318 102 L 334 114 L 332 129 L 312 132 L 294 122 Z",
  // New Zealand
  "M 346 126 L 354 124 L 352 136 L 344 134 Z",
] as const;

export const INDIA_HIGHLIGHT_PATH =
  "M 248 56 L 258 54 L 268 62 L 264 72 L 258 83 L 251 74 L 246 64 Z";
