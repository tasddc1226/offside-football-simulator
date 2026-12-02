"""Writes <work>/gen/<job>.prompt for every layer edit of the single standing figure (sheet S).

usage: jobs.py <work dir> > <work dir>/joblist   (lines: "<job> <sheet>")
Every job edits gen/base-S.png (one standing figure, 1024x1536, magenta background).
Headbands (band-<hair>-S) edit their hair sheet gen/hair-<hair>-S.png instead, so they run last.

Style (T-11-869, owner pick 2026-12-01 "B''a"): the earlier three-quarter pose (head and body turned towards the
viewer's right, eyes looking sideways) with head about 44% of the height, very bold black outline, flat two-tone
cel shading. Hair silhouettes are exaggerated so styles stay apart at 24 px, and every
hairline is a hard outlined edge (a skin-coloured fade breaks the skin / hair colour split in build.py).
Kit and keeper boots are light grey: build.py takes grey boot pixels as the tintable boot part, and black boots
merge with the outline, so the chosen boot colour would show only on the soles.
"""
import os, sys
P = sys.argv[1]
os.makedirs(f'{P}/gen', exist_ok=True)
S = 'S'
KEEP_CLOTHES = 'Do not change the clothing (white undershirt and white shorts stay) and keep the feet bare.'
KEEP_BALD = 'Keep the head completely BALD and the face unchanged.'
FLAT = ('Draw it in the same style: the same very bold black outline, flat colour with exactly two tones '
        '(one base tone and one shadow or highlight tone), no gradients, no fades, no texture or noise.')
SIL = ('The hair must read clearly as a distinct SILHOUETTE even when the figure is shown only 24 pixels tall: '
       'exaggerate its outer shape and volume and enclose it with the same very bold black outline as the head. '
       'Every hairline is a HARD EDGE: a crisp outlined line, NO skin-coloured gradient fade, no shaved shading. ')
HAIR = {
    'short': 'a short tidy crop. The sides are short but end in a crisp outlined line above the ears. '
             'A BIG clear front quiff on top (about 20% bigger than a normal quiff) rising up so the head shape changes visibly',
    'fringe': 'a long side-swept fringe: a big chunky lock sweeps across the forehead down to one eyebrow, '
              'the volume piled heavily to one side and jutting out beyond the head (about 20% bigger than a normal fringe) so the head outline becomes clearly asymmetric',
    'long': 'shoulder-length wavy hair falling past the ears onto the shoulders, wider at the bottom than at the top, '
            'with a thin plain white headband across the top of the head',
    'mohawk': 'a tall upright mohawk: a single strip of hair standing high along the middle of the head '
              '(as tall as about a third of the head height), with the sides SHAVED BALD (plain skin, no stubble)',
    # T-11-871: the side-parted slick cut and the thin buzz cut both read as "a cap on the skull" below 34 px,
    # so slick became a swept-back volume with tips behind the head and buzz a solid square-cornered cap.
    'slick': 'thick SLICKED-BACK hair (a pomade "slick back"): all hair is combed from the forehead straight BACK over the '
             'crown towards the viewer-left (the back of the head). The front hairline sits LOW, about halfway between the '
             'top of the bald head and the eyebrows, so the forehead looks short. It has real VOLUME: a smooth rounded mass '
             'rising about 15% of the head height above the bald skull, highest just behind the forehead, ending in two or '
             'three pointed swept-back tips that stick out behind the head at the viewer-left, above and behind the ear. '
             'Three long parallel lighter-grey comb strands run from the forehead to the back. No parting, no forward quiff, '
             'no loose strand on the forehead, nothing pointing to the viewer-right',
    'buzz': 'a military BUZZ CUT / crew cut: very short dense hair that covers the whole scalp like a solid dark cap. The '
            'front hairline sits LOW (halfway between the top of the bald head and the eyebrows), a nearly STRAIGHT horizontal '
            'line with SQUARE 90-degree corners at the temples, then goes straight down in front of the ear as a short squared '
            'sideburn. It adds a thin even layer (about 5% of the head height) and the top is slightly FLAT. The outer outline '
            'has a tidy row of tiny short bristle bumps along the top; one flat lighter-grey patch on the top shows the short cut',
    'afro': 'a BIG round curly afro, clearly wider than the head on both sides and taller on top (about 1.5 times '
            'the bald head width), curls suggested only by a scalloped bumpy outer outline and two or three clean '
            'inner curve lines',
    'bun': 'hair pulled back tight on the scalp and tied in a round top knot bun: a clear ball of hair sitting on '
           'top of the crown, about a third of the head width',
    'spiky': 'short messy spiky hair: seven or eight sharp pointed spikes sticking up and outwards, a jagged crown '
             'silhouette',
    # build.py stores the shaved hair part half transparent, so the skin shows through like stubble.
    'shaved': 'a freshly shaved head: a single flat shadow tone of very short stubble covering the whole scalp, '
              'ending in a crisp hairline; it adds no volume',
    'dread': 'medium-length chunky dreadlocks: thick rope-like locks fanning out from the crown and falling to the '
             'shoulders, clearly wider than the head',
    'fauxhawk': 'a spiky faux-hawk: a strip of tall pointed spikes along the middle of the head, peaking at the '
                'front, with short hair on the sides ending in a crisp outlined edge',
    'ponytail': 'hair pulled back tightly on the scalp and tied in a thick ponytail; the ponytail sticks out behind '
                'the head and hangs down beside the neck on one side, clearly visible from the front',
    'mullet': 'a mullet: short on top and sides with longer hair at the back reaching the nape and flaring out '
              'onto both shoulders behind the neck',
}
EXPR = {
    'happy': 'a happy relaxed wide smile with open eyes',
    'wink': 'winking the viewer-right eye with a subtle smile',
    'pain': 'a pained expression with eyes squeezed shut and gritted teeth',
    'tired': 'tired half-lidded eyes with a flat mouth',
    'blink': 'both eyes gently closed (a blink) with a calm small smile',
    'shout': 'shouting with a wide open mouth and determined eyes',
}
jobs = {}
for k, v in HAIR.items():
    jobs[f'hair-{k}-{S}'] = (f'Add hair: {v}, dark charcoal. {SIL}{FLAT} Face, eyebrows and ears stay as they are '
                             f'where the hair does not cover them. {KEEP_CLOTHES}')
jobs[f'kit-{S}'] = (f'Dress the figure in a football kit drawn over the body: teal short-sleeve jersey with a white V collar '
                    'and white sleeve trims, navy shorts, mustard yellow socks up to below the knee, '
                    'LIGHT GREY football boots (flat, clearly lighter than the black outline) with mid-grey soles. Sleeves and shorts may be slightly larger than the white base clothes so they fully '
                    f'cover them. Arms, hands and legs keep their exact positions. {FLAT} {KEEP_BALD}')
jobs[f'army-{S}'] = ('Dress the figure in a military training uniform drawn over the body: long-sleeve olive woodland '
                     'camouflage shirt (a few big flat camouflage blobs, no fine pattern), full-length matching camouflage '
                     f'trousers, charcoal combat boots. Hands stay visible. Arms and legs keep their exact positions. {KEEP_BALD}')
jobs[f'suit-{S}'] = ('Dress the figure in a smart dark navy two-piece suit drawn over the body: long-sleeve jacket with '
                     'lapels, white shirt collar and a dark tie, long trousers, black dress shoes. Hands stay visible. '
                     f'Arms and legs keep their exact positions. {KEEP_BALD}')
jobs[f'keeper-{S}'] = ('Dress the figure in a goalkeeper kit drawn over the body: teal LONG-sleeve goalkeeper jersey reaching '
                       'the wrists with a white V collar and padded elbows, navy shorts, mustard yellow socks up to below '
                       'the knee, LIGHT GREY football boots (flat, clearly lighter than the black outline) with mid-grey soles. Hands stay bare. Arms and legs keep their exact '
                       f'positions. {FLAT} {KEEP_BALD}')
for k, v in EXPR.items():
    jobs[f'expr-{k}-{S}'] = (f'Change ONLY the facial expression to {v}. Eyebrows may follow the expression. Keep the head '
                             'completely BALD and keep the head outline, ears, clothing, body and pose identical.')
NO_HAIR = 'Keep the head BALD.'
jobs[f'beard-stubble-{S}'] = (f'Add a light short stubble beard along the jaw, chin and upper lip: one flat dark-grey tone '
                              f'with a crisp edge, no dots or noise. Keep the mouth, eyes and expression identical. {NO_HAIR} {KEEP_CLOTHES}')
jobs[f'beard-full-{S}'] = (f'Add a short neat FULL beard covering the jaw, chin, cheeks below the ears and the upper lip, '
                           f'dark charcoal with a crisp bold outline. The mouth stays visible. Keep eyes and expression '
                           f'identical. {FLAT} {NO_HAIR} {KEEP_CLOTHES}')
jobs[f'acc-goggles-{S}'] = ('Add sports goggles over the eyes: a solid BLACK frame and strap around the head, and PALE '
                            'LIGHT-GREY glass lenses (clearly lighter than the frame) through which the eyes are not visible. '
                            f'Nothing else changes. {NO_HAIR} {KEEP_CLOTHES}')
jobs[f'acc-wrist-{S}'] = (f'Add a plain WHITE sweatband on both wrists. Hands and arms keep their exact positions. Nothing '
                          f'else changes. {KEEP_BALD} {KEEP_CLOTHES}')
jobs[f'acc-armband-{S}'] = (f'Add a yellow captain armband around the upper arm on the viewer-left side, over the white sleeve. '
                            f'Nothing else changes. {KEEP_BALD} {KEEP_CLOTHES}')
jobs[f'acc-gloves-{S}'] = ('Put a pair of plain WHITE padded goalkeeper gloves on both hands, a little bigger than the bare '
                           'hands, with a short wrist strap. Arms and fingers keep their pose. Nothing else changes. '
                           f'{KEEP_BALD} {KEEP_CLOTHES}')
jobs[f'acc-knee-{S}'] = (f'Add a plain WHITE knee pad on both knees, strapped around the knee and following the leg. Nothing '
                         f'else changes. {KEEP_BALD} {KEEP_CLOTHES}')
jobs[f'acc-bandage-{S}'] = ('Add a small white adhesive bandage patch on the forehead, slightly to the viewer-right. Nothing '
                            f'else changes. {KEEP_BALD} {KEEP_CLOTHES}')
jobs[f'prop-bouquet-{S}'] = ('The figure holds a small bouquet of colourful flowers in the hand on the viewer-left side, at '
                             f'waist height, without moving the arm. {KEEP_BALD} {KEEP_CLOTHES}')
jobs[f'prop-crutch-{S}'] = ('The figure leans on a wooden crutch tucked under the arm on the viewer-left side, the crutch '
                            'reaching the floor beside the foot, without moving the body, and has a white elastic bandage '
                            f'wrapped around the viewer-right knee. {KEEP_BALD} {KEEP_CLOTHES}')
HEAD = ('Use your built-in image generation tool (image_gen) exactly once to EDIT Image 1, then copy the generated PNG to '
        './gen/{job}.png (create nothing else). Do not write code to draw or modify the image.\n\nImage prompt:\n'
        'Use case: precise local edit for a paper-doll layering system. Image 1 is the {what} of the OFFSIDE mini '
        'footballer: one standing figure, its head and body turned three-quarters towards the viewer\'s right with the eyes '
        'looking sideways; keep that exact turn and gaze. The output must keep the SAME canvas size, the SAME figure in the SAME position, '
        'SAME pose and SAME scale, pixel-aligned with Image 1, so the change can be cut out and laid over Image 1. Keep '
        'everything not mentioned exactly identical: face, eyes, eyebrows, ears, head outline, skin colour, body, arms, '
        'hands, legs, pose, the very bold black outline weight, the flat 2-tone cel shading style, and the perfectly flat '
        'pure magenta (#FF00FF) background (no shadow, floor, text, border or checkerboard).\nChange ONLY this:\n')
for job, change in jobs.items():
    open(f'{P}/gen/{job}.prompt', 'w').write(HEAD.format(job=job, what='BASE BODY') + change + '\n')
    print(job, S)
# Headbands sit on the hair, so each hairstyle gets its own band edit of its hair sheet (run.sh feeds gen/hair-<h>-S.png).
for h in [*HAIR, 'bald']:  # band-bald edits the bald base sheet (run.sh)
    job = f'band-{h}-{S}'
    change = ('Add a plain WHITE sports headband around the forehead, worn OVER the hair and following the round head, as '
              'wide as a real sweatband, with the same very bold black outline. The hair keeps its style, volume, outline '
              'and colour and only bulges a little above and below the band. If the figure already wears a thin headband, '
              f'widen that one instead of adding another. Nothing else changes. {KEEP_CLOTHES}')
    what = 'BASE BODY' if h == 'bald' else 'figure with its hairstyle'
    open(f'{P}/gen/{job}.prompt', 'w').write(HEAD.format(job=job, what=what) + change + '\n')
    print(job, S)
