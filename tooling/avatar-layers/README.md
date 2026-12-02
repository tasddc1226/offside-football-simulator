# Avatar layer pipeline

This pipeline builds `packages/game/assets/avatar-layers/*.png` and `packages/game/src/avatar-layers.json`. Generated sheets live in a work directory outside the repo (about 2 MB each).

```sh
W=/path/to/work; mkdir -p $W/gen $W/cut $W/out
# gen/base-S.png: the bald base body, one standing figure (1024x1536, flat magenta background).
# The T-11-869 base is the owner-picked "B''a" style: the earlier three-quarter pose and sideways gaze, head about 44% of the
# height, very bold outline, flat 2-tone shading.
uv run --no-project python tooling/avatar-layers/jobs.py $W > $W/joblist   # writes gen/<job>.prompt
# Every job edits the base (about 1–2 minutes each, run 5 at a time). Headbands (band-<hair>-S) edit their hair sheet, so they go last.
grep -v '^band' $W/joblist | xargs -n2 -P5 tooling/avatar-layers/run.sh $W
grep '^band' $W/joblist | xargs -n2 -P5 tooling/avatar-layers/run.sh $W
PY="uv run --no-project --with pillow --with numpy --with scipy --with opencv-python-headless --with pyoxipng python"
for f in $W/gen/*.png; do $PY tooling/avatar-layers/key.py $f $W/cut/$(basename $f); done
$PY tooling/avatar-layers/build.py $W packages/game/assets/avatar-layers packages/game/src/avatar-layers.json
node tooling/avatar-layers/mobile-sources.mjs                    # Metro require table
```

- `run.sh` runs one Codex `image_gen` edit with a 12-minute limit. Pass the prompt on stdin, because a positional prompt after `--image` is read as another image.
- `jobs.py` asks for exaggerated hair silhouettes (styles must stay apart at 24 px), hard outlined hairlines (a skin-coloured fade breaks the colour split) and exactly two flat tones. image_gen overshoots size words, so ask for relative changes ("10% bigger") rather than ratios.
- `key.py` removes the magenta background with binary alpha and recolours magenta spill on the edges to the outline colour.
- `build.py` works on the figure:
  1. Aligns the edit to the base (ECC on tones, falling back to the silhouette).
  2. Keeps only the pixels that changed, plus the outlines bridging them. Outfits and body accessories keep only rows from the neck down, face layers only rows above it, because an edit sometimes redraws the other half a few px off.
  3. Splits those pixels by colour into skin, tintable materials and fixed-colour parts.
     Hair below the kit collar goes to `hair-<style>-back`, drawn behind the body. A headband is cut against its own hair sheet, so it wraps that hairstyle. `band-bald` is cut against the base, because `bald` has no hair layer. The shaved hair part is stored half transparent so it reads as stubble.
  4. Downscales each layer by `SCALE` (0.3, a ~390 px figure), keeping its parts gap-free.
  5. Packs the atlas `stand.png` (skyline packing, trying sheet widths for the smallest area) and recompresses it losslessly with oxipng, keeping RGBA8 (the app decoder reads only that). It also writes a lossless `stand.webp` with the same pixels for the web (about 40% smaller). The head box is the fixed `HEAD_BOX` (T-11-871): it sizes every figure, so redrawing a hairstyle must not move it. Measure it again only for a new base body.
  Before T-11-869 the pipeline traced two pose sheets (A: 10 poses, B: 8) at `SCALE` 0.6 and shipped only `stand` (T-11-270); see git history.
- `preview.py` composites layers the way the renderer does, for checking a build:

  ```sh
  $PY tooling/avatar-layers/preview.py <atlas dir> <data json> out.png "poses=stand;layers=kit,hair-afro;hair=6e4428"
  ```

Check every hairstyle, outfit and accessory before replacing the committed atlas. image_gen sometimes moves a limb or redraws a face. When that happens, delete `gen/<job>.png` (and `gen/band-<hair>-S.png` for a hair job) and run that job again.

To redraw only a few hairstyles, start from the previous work directory, delete just those `hair-*` and matching `band-*` sheets in `gen` and `cut`, and rebuild. Then compare the old and new atlas layer by layer: the layer names, `poses` and the pixels of every other layer must stay the same (T-11-871 changed only slick and buzz with their headbands).
