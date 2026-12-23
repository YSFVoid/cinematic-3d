# Scene craft

## Work from the closest view

Estimate how many pixels the subject occupies. A wheel close-up exposes the sidewall, rim depth, axle and caliper. A distant vehicle needs readable proportions and contact. Model the details the lens can resolve.

Inspect the source hierarchy, units, pivots, skin, animations and texture dependencies. Scale on a wrapper to preserve the authored rig. Test the actual import after moving files. Check decoder paths, filename case, normals at grazing angles and the near and far planes. Haze can hide a clipping error until the next camera move.

## Make surfaces legible

Tag colour and emissive textures with the correct colour space. Keep normals, roughness and other data maps linear. Light in linear space, then tone map and convert for display once. If a postprocessing pass washes out the picture, compare a direct render at the same exposure.

Move a broad light across the hardest surface. Metal needs something to reflect, even in black space. Use a bright environment hidden from the camera. A neutral strip can restore the colour of gold or skin in a red room. The same strip can turn black parts grey, so lower the shine of plain surfaces beside the gold. Give paint a separate clear coat. On a wall of small tiles, make the bevels matte, since glossy ones break up into dotted lines. If a dial turns grey, reduce the coat and glass reflection before changing its colour.

Use bloom sparingly on lamps. Check the shape of the brightest highlight and the darkest silhouette. For additive flares, keep sample counts separate from accumulated alpha. Dividing the live image by a flare's alpha can draw a dark square around the light. Clamp a negative shader base before a fractional `pow`. Coordinates can step just outside 0 to 1 at an antialiased edge, so `pow(1.-uv.y, 1.4)` needs the clamp too. A white line along a steam card came from this. For a glint, cross two soft streaks and inspect the result in motion.

## Anchor movement to the subject

**Cars.** Put the tyre contact at road height. Rotate each wheel by signed distance divided by rolling radius in radians. Keep steering on a separate pivot and the caliper stationary. Drive road markings, wheel motion and reflected scenery from the same distance. Keep droplets in panel coordinates.

Inspect a wet road from tyre height. Vary reflection blur with asphalt roughness and puddles. Blur the mirrored image mainly along the screen's vertical axis. For a floating car, compare the contact shadow, reflected light below the body and tyre height. Thin the spray until the wheel and tail lamps remain visible.

**Boats.** Sample the water shader's large swells at bow, stern, port and starboard. Use the differences for pitch and roll and the average for heave. Leave fine ripples out of hull motion. This approximates buoyancy. Tie wake direction and foam to travel through water. Check the side view for a gap at the waterline and the bow for a reflection seam.

**Mechanisms.** Drive meshing parts from one clock and real tooth counts. Check phase, axle spacing and rotation direction. Offset plates and wheels enough to see the mesh. Give bevels and brushed surfaces different highlight directions. In an exploded shot, move assemblies along their axes and stagger the landings. Slow a fast mechanism for a macro view.

**Pouring liquids.** Follow each drop from the spout as a free fall and draw the stream through drops of increasing age. Work back from the landing point to place the vessel, including the drift of the spout. Get the stream's radius from flow divided by speed and the level in the glass from the volume that has landed. Test that the stream clears the rim. Drive the sound from the same speed and level. The [transmissive material](library.md) renders the scene again in every pass that shows it, so give a mirror image an opaque copy.

**Products and spaces.** Set real dimensions, edge bevels and pivot locations. Sweep a light over seams and labels. Walk the lowest and widest camera paths to check doors, glazing, reflections and light leaks.

**Flight.** Derive heading, banking and the trail from the same path. Test for discontinuities at joins. Near rocks and dust convey speed while distant stars barely shift. At long range, give the trail and glint enough projected width to keep the craft visible. Keep the key direction consistent across vehicle, rocks and planet. Follow the craft with the shadow volume.

**Characters.** Inspect balance and weight transfer before polishing poses. Check joint limits, foot planting and occlusion from every revealing angle. A flat backdrop works only where missing parallax stays invisible.

Across environments, separate near, middle and distant layers by parallax and contrast. Vary repeated geometry with a stable seed. Align rain and spray with travel and wind. Check for particles inside shelter or crossing the lens.

## Build a brand reveal

Use the supplied SVG. Parse filled outlines with `SVGLoader` and `path.toShapes()`. Preserve holes and source coordinates. Trace alpha only for strokes or clipped regions that lack usable closed paths. Keep the bevel narrower than the smallest stroke or gap. Check tight corners close up.

If a moving part docks into the mark, derive both from the same outline. Test the endpoint and the route past each letter. Keep flying objects outside the sightline between lens and logo. A dark pause can strengthen a reveal if the silhouette remains visible.

Check every word as the background moves. A blue word can disappear against a bright nebula during an orbit. Dim the background locally or change the angle. Hold the finished mark long enough to read it beside any [reel typography](reels.md).

For a transparent animated sign, extrude a solid body from the alpha outline and map the clip to its face. For shallow luminous letters, a few depth layers with increasing brightness thresholds can suggest thickness. Inspect the edge in profile. Use actual geometry where the camera sees the sides. Match the [source frame](cinematics.md) to the physical action when a prop enters a screen.
