# Bouquet Point-Lines

This project draws a hand-tied bouquet of blue hydrangeas, white roses, leaves,
stems, and a blue ribbon. It creates the artwork procedurally: JavaScript
computes thousands of colored points and line segments, and WebGL renders and
animates them. It does not load image assets or use a 3D model.

The whole site is [boquet.html](./boquet.html): HTML, CSS, JavaScript, and both
WebGL shaders are inline. There is no framework, build step, or package
installation.


## Rendering pipeline

1. `buildScene()` describes bloom centers, directions, sizes, leaves, stems,
   and ribbon.
2. `addRose()`, `addHead()`, `addLeaf()`, and `addStem()` create their parts.
   `petalSurface()` is the shared surface generator for petals, sepals, and
   leaves.
3. Surface locations are sampled and written to `PTS`; fine decorative
   segments go into `HAIR`; faint background connections go into `CONN`.
4. Each packed vertex has 11 floats: position (3), color (3), animated
   direction/vector (3), seed (1), and tip flag (1).
5. `buf()` uploads the arrays to GPU buffers once. `frameLoop()` updates time
   and rotation, then the vertex shader animates and projects the vertices.
   Surface points are drawn first; transparent lines are drawn afterward.

The artwork is a point cloud rather than a polygon mesh. The lines add small
details and depth cues between those points.

## Math helpers

The helper functions near the start of the script are the building blocks for
the geometry:

| Helper | What it computes | Why the scene uses it |
| --- | --- | --- |
| `rand()` | Advances a fixed-seed recurrence, converts its unsigned 32-bit state to a number in `[0, 1)`. | Repeatable pseudo-random variation in point locations, colors, and shapes. |
| `rnd(a, b)` | `a + rand() * (b - a)`. | A random value in the requested range. |
| `clamp(x, a, b)` | Restricts `x` to the inclusive interval from `a` to `b`. | Prevents parameters such as surface coordinates from going outside their intended range. |
| `smooth(a, b, x)` | Maps `x` into `[0,1]`, clamps it, then applies `t*t*(3-2*t)`. | A smooth transition with a soft start and end instead of a hard edge. |
| `mix3(a, b, t)` | Component-wise linear interpolation: `a + (b-a)*t`. | Blends RGB colors, such as a petal's base color into its edge color. |
| `norm(v)` | Divides a 3D vector by its length; uses length 1 if the vector is zero. | Turns directions and surface normals into unit vectors. |
| `cross(a, b)` | Returns a vector perpendicular to both input vectors. | Builds coordinate frames and surface normals. |
| `dot(a, b)` | Returns `a.x*b.x + a.y*b.y + a.z*b.z`. | Measures alignment, especially between a normal and the light. |

`TAU` is `2*pi`, one full turn in radians. `GOLDEN` is
`pi*(3-sqrt(5))`, approximately 2.4 radians or 137.5 degrees. Angles in the
geometry code are in radians.

`shade(color, amount)` multiplies each RGB channel by `amount` and caps it at
1. The seeded generator makes the generated variation repeatable; it is not
used for cryptographic randomness.

## Coordinate frames: moving local geometry into the bouquet

It is convenient to define a petal around its own origin, then orient it toward
its flower. The local helper `frame(center, axis)` builds three perpendicular
unit axes:

1. `Z = norm(axis)` points along the part's facing direction.
2. `X = norm(cross(worldUp, Z))` points sideways. If that cross product is
   nearly zero (the axes are almost parallel), the code uses `[1, 0, 0]`
   instead.
3. `Y = cross(Z, X)` completes the basis.

For a local point `(px, py, pz)`, `pt()` computes:

```text
worldPoint = center + X*px + Y*py + Z*pz
```

`dir()` uses the same weighted sum but leaves out `center`, because directions
must rotate but must not be translated. This distinction lets one petal shape
be reused at many positions and orientations.

## How `petalSurface()` shapes petals

`petalSurface(o)` returns three functions: `pos(u, v)` for a surface point,
`width(u)` for the petal width, and `inner(u)` for an approximate surface
normal. `u` travels from the base (`0`) to the tip (`1`); `v` travels across
the petal from one edge (`-1`) to the other (`1`).

### 1. Build the curved centerline

The code uses 140 steps and stores radial position `R`, height `Zt`, and angle
`PH` in lookup tables. At each step:

```text
phi(u) = phi0 + a1*u + a2*u^3
r      = r + sin(phi)*L/140
z      = z + cos(phi)*L/140
```

`L` is petal length. `phi0`, `a1`, and `a2` control the initial direction and
how that direction bends along the length. When `pos()` is called between
table entries, it linearly interpolates the stored values.

### 2. Taper the width

The unmodified width profile is:

```text
width(u) = W * sin(pi * u^wp)^wq
```

`W` is maximum half-width. The sine makes the petal narrow at both ends and
wider in the middle; `wp` and `wq` change where and how quickly it widens.
When `serr` is nonzero, a sinusoidal multiplier adds small edge scallops,
faded in near the base with `smooth()`.

### 3. Shape the cross-section

The across-petal coordinate is `sv = v * width(u)`. The code computes an
additional normal offset:

```text
off = width * (
    -k*v^2
    + ruf*sin(u*fr + ph + 1.3*v)*v^2*smooth(0.15, 0.6, u)
    - 0.10*exp(-v^2/0.02)
)
```

The terms have separate effects:

- `-k*v^2` cups both edges relative to the center.
- The `ruf*sin(...)` term adds small irregular ripples toward the rim.
- The negative exponential makes a narrow crease along the center.

The petal's twist angle is `twist = o.tw*u`. The pair `(sv, off)` is rotated
by that angle:

```text
side   = sv*cos(twist) - off*sin(twist)
normal = sv*sin(twist) + off*cos(twist)
```

This rotates the cross-section, not the entire petal. The normal component
then offsets the centerline, while `side` moves across it. Finally, `az`
rotates the petal around its local axis and `bend*u^2*L` adds an outward curve.
Together these controls produce a cupped, twisted, slightly irregular surface
without simulating real plant physics.

## Normals, colors, and light

To estimate a petal's surface normal at `(u, v)`, `addPetal()` evaluates three
nearby points:

```text
p  = pos(u, v)
pu = pos(u + 0.004, v)
pv = pos(u, v + 0.004)
normal = norm(cross(pu - p, pv - p))
```

The cross product is perpendicular to the local surface. Its direction can
point either way, so `inner(u)` supplies an expected direction and the code
flips the normal if their dot product is negative. The normal is then rotated
to world space with `frame.dir()`.

Lighting uses a fixed unit vector `LIGHT`. The diffuse term is
`max(0, dot(normal, LIGHT))`: a normal facing the light has a positive dot
product, while one facing away contributes zero. The final brightness also
includes a base brightness, a gradual adjustment along the petal, a small
random variation, and the optional `ao` factor. Color gradients are blended
with `mix3()` before `shade()` applies brightness.

The `mode` argument chooses the color logic:

- `leaf` blends dark and light greens and adds a center vein and side veins.
- `sepal` blends blues, violet, and pale edges.
- `petal` blends cream and white, then adds cool shadows and vein-like detail.

## Placing the flowers

### Roses: golden-angle spiral

For petal number `i`, `addRose()` uses:

```text
t  = i / N
az = i * GOLDEN + small_random_jitter
```

Each petal turns about 137.5 degrees from the previous one. Because this angle
does not divide a full turn evenly, petals spread around the center without
forming obvious radial rows. As `t` increases, the petals also get longer and
wider, start farther from the center, and change their bend and starting
angle. That combination creates a tight center and more open outer petals.

### Hydrangeas: even-area spherical cap

`addHead()` distributes florets over a dome with maximum polar angle
`TH = 1.5` radians. For floret `i` of `n`, it computes:

```text
f     = (i + 0.5) / n
theta = acos(1 - f * (1 - cos(TH)))
phi   = i * GOLDEN
d     = (sin(theta)*cos(phi), sin(theta)*sin(phi), cos(theta))
```

The surface area of a spherical cap grows with `1 - cos(theta)`, not
proportionally to `theta`. The `acos()` formula inverts that relationship, so
even steps in `f` represent approximately equal areas and avoid crowding
florets at the dome's top. `phi` spreads them around the dome using the same
golden-angle idea as the roses. Each floret is oriented along `d` and gets
four petal-shaped sepals around a small center.

### Stems, leaves, and ribbon

Each stem follows a quadratic Bezier curve between its endpoints:

```text
B(t) = (1-t)^2*A + 2*(1-t)*t*C + t^2*D
```

`A` and `D` are the ends; `C` is the control point that pulls the stem into a
curve. The stem surface uses a circle around that path:
`(cos(angle), 0, sin(angle))*radius`. Sampling `t` and `angle` gives the
cylindrical points. The radius grows slightly toward the tie, and occasional
short segments form thorns or small stem details.

Leaves and ribbon loops reuse `petalSurface()` with their own dimensions and
color mode. The tie, bow loops, and tails are positioned explicitly in
`buildScene()`.

## Randomness and secondary lines

`_s` starts from a fixed seed. `rand()` updates it with the recurrence
`(_s * 1664525 + 1013904223) >>> 0`, then divides by `2^32`. `>>> 0` converts
the result to an unsigned 32-bit integer. The generator is used for variation
in sampling and appearance, so the bouquet is not perfectly regular while
remaining repeatable.

While petals and stems are built, selected surface points are saved in
`surfSamples`. To create the faint web behind the bouquet, `buildScene()` groups
these points into narrow bins by their `y` coordinate. It repeatedly selects
a point and another point from the same or a neighboring bin. Pairs too close
or too far apart in `x` are rejected. Accepted pairs become two endpoints at
a slightly lower `z`, with a muted random color. A guard limit stops the
search if too few valid pairs can be made.

## Animation and projection

### Vertex animation

The vertex shader's `flow(p, t)` returns a three-dimensional displacement.
Each coordinate combines two sine waves:

```text
flow.x = sin(1.9*p.y + 0.55*t)
       + 0.6*sin(3.1*p.z + 1.3*p.x + 0.37*t)

flow.y = sin(2.2*p.x + 0.47*t + 1.7)
       + 0.6*sin(2.7*p.z - 0.41*t + 0.9*p.y)

flow.z = sin(2.9*p.x + 1.1*p.y + 0.43*t)
       + 0.6*sin(2.5*p.y - 0.52*t)
```

In a sine wave, the coefficients on position control spatial frequency, the
coefficient on `t` controls animation speed, and the added constants shift
the phase. Combining waves with different directions, speeds, and phases
prevents the bouquet from moving as one rigid object.

Each vertex receives three layers:

```text
p += 0.045 * flow(p, time)
p += 0.012 * flow(3.7*p + 4, 1.9*time)
p += 0.0035 * per-seed sine offsets
```

The first layer is the broad drift; the second is smaller, faster detail; the
last adds tiny per-point motion using the stored seed. Line vertices marked as
tips also use their stored vector to sway. This movement is intentionally
small so the flowers remain recognizable.

### Rotation and pointer easing

Pointer coordinates are mapped from the viewport to approximately `[-1, 1]`.
Each frame, `mouse.x` and `mouse.y` move 5% of the remaining distance toward
their pointer targets. This simple interpolation eases the motion.

The rotation angles combine pointer input with slow idle motion:

```text
ay = 0.10*sin(0.23*t)       + 0.28*mouse.x
ax = 0.04*sin(0.17*t + 1.0) + 0.16*mouse.y
```

The code takes the sine and cosine of `ax` and `ay` and packs them into a
3-by-3 rotation matrix. In terms of the rotated point `q = R*p`, its
components are:

```text
q.x = cos(ay)*p.x + sin(ay)*p.z
q.y = sin(ax)*sin(ay)*p.x + cos(ax)*p.y - sin(ax)*cos(ay)*p.z
q.z = -cos(ax)*sin(ay)*p.x + sin(ax)*p.y + cos(ax)*cos(ay)*p.z
```

This is the combined X/Y rotation used to turn every point around the bouquet
center; it does not rebuild the flower geometry.

### Projection and draw passes

After rotation, the shader computes `w = 6 - q.z`, where `q` is the rotated
point, and writes:

```text
gl_Position = (
    q.x * F / aspect,
    (q.y + 0.45) * F,
    (-0.15*q.z - depthBias) * w,
    w
)
pointSize = basePointSize * 6 / w
```

`F` is a scale selected to fit the bouquet to the viewport; `aspect` is the
canvas width divided by its height. WebGL divides clip-space x, y, and z by
the fourth component `w`. As a result, points with larger `q.z` are closer
and appear larger, while points with smaller `q.z` appear smaller.
`depthBias` is zero for the surface points and slightly positive for the
decorative lines, helping separate those lines from the surfaces.

The renderer first draws opaque surface points with depth testing. It then
enables alpha blending and draws the faint background connections and brighter
decorative lines. `resize()` updates the canvas and viewport with the window
size, limiting device-pixel ratio to 2 to avoid unnecessarily large buffers.
`frameLoop()` caps elapsed time per frame at 0.05 seconds so a delayed frame
does not cause a large animation jump.

## Deploy to Vercel

This is a static HTML site; it needs no build command. [vercel.json](./vercel.json)
rewrites `/` to `/boquet.html` without changing the address shown in the
browser. From this directory, deploy with:

```powershell
vercel --prod
```
