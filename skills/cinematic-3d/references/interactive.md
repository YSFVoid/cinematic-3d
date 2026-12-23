# Interactive scenes

## Set the home view

Frame the product and its contact shadow together. Leave steering room ahead of a moving vehicle. In a walkthrough, show a clear path and an object of familiar size. Save the camera position, lens and orbit target once that view works.

Expose the actions the user needs. Keep labels beside controls and provide a visible reset. Support the intended touch gestures and keyboard actions. Preserve keyboard focus in forms and scrolling outside the viewport. Respect reduced motion for automatic travel.

## Switch cameras without a jump

Keep camera state separate from simulation state. When a moving shot hands control to orbit, initialize the new camera from the current pose and choose a target on the subject. Stop the old controller and its damping. On reset, clear stale input before restoring the home view.

Use absolute time for scripted poses. For physics, accumulate elapsed seconds, step at a fixed interval fine enough for the fastest contact and interpolate for display. Limit catch-up after a stall. Clear held inputs on blur and reset the clock baseline on resume.

Share update and draw functions with a film. Reset simulation history and random seeds before replay. Capture owns its clock, resolution and camera. Disable the live loop during export.

## Resize the complete view

Skip zero-sized containers. Update projection, drawing buffer and postprocessing targets in the same resize. Recompute the home framing while preserving intentional user zoom.

For a sphere of radius R centred on the aim point, take the vertical half angle v in radians and aspect a = width / height. The horizontal half angle is atan(a × tan(v)). Set the camera distance to at least R / sin(the smaller half angle), plus margin. Check projected landmarks for a deliberate close-up, a moving target or a subject away from centre.

## Measure the device

Warm up the heaviest moving view and time delivered frames for several seconds. Record the backend, device, viewport, drawing size, median and slow frames. A 60 fps budget allows 16.7 ms. At 30 fps it allows 33.3 ms. A smooth median can hide a long stall.

In Windows headless Chromium, try `--use-angle=d3d11 --enable-gpu` and confirm the renderer. Software rendering can verify controls. Measure speed on the intended GPU. For WebGPU features test adapter, device and material initialization, then the fallback if supplied.

If reducing resolution helps, inspect full-screen passes, transparency and reflection buffers. Otherwise measure draw calls, CPU updates and asset churn. Instance repeated meshes, limit shadow coverage and use distant detail levels. Check thin edges and reflections again.

Compile expensive objects before their first visible shot. A compilation stall can drop adaptive resolution. Allow each camera to recover detail after the stall. Refine a paused picture at full size.

## Exercise the build

Test a desktop viewport and narrow widths such as 375 and 320 px. Use actual pointer, touch and keyboard input. Pause, resume, change cameras, zoom, drag, reset and drag again. Check the full text of labels, projected subject bounds, hide and show controls, background resume and browser errors. Inspect the heaviest material or weather preset and the loading state for a missing asset.

On teardown, release owned listeners, animation callbacks and GPU resources. Keep shared assets until the last view releases them.
