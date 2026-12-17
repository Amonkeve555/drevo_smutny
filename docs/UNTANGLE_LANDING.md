# Untangle public landing

The public site, login and signed-in workspace share the Untangle name and [animated wordmark](../src/components/wordmark.tsx). Workspace initials are derived from the active company name. Open `/welcome` for the landing and `/welcome#cena` for the pricing section. Anonymous visitors in cloud mode also see the landing at `/`. The demo and authenticated dashboard routes are unchanged. The upper-right link opens `/login` for guests. For a verified account it links to the workspace instead.

The comic adapts the author's earlier webdesign scroll prototype to React. Five stops share the same position for scrolling, explicit chapter controls and optional playback. Landscape phones show the illustration and caption side by side. Very short windows use chapter buttons. Reduced motion switches between discrete states. The example connects an inquiry to stock and pricing. Its elapsed times, inputs and outcomes are fictional. Other examples include simplifying handoffs, using a calculator and extracting details from unstructured emails with AI. The story is presentation only, with no business reads, AI requests, proposals or approvals. The final chapter and pricing section offer “Pojďme to probrat”. A native dialog prepares an optional plain-text message in memory, opens the visitor’s own email app for review and sending, and lets the visitor copy the address. Without JavaScript, the links fall back to mailto. No server submission, tracking or automatic sending is involved.

- [Desktop preview](untangle-desktop.png) and [mobile preview](untangle-mobile.png)
- [Components and local artwork](../src/features/landing) and [scoped styles](../src/app/landing.css)
- [Keyboard, motion, contrast and contact checks](../tests/e2e/landing.spec.ts) and [fake cloud checks](../tests/cloud/auth.spec.ts)
- [Previous design](landing-preview.png)

## Discovery and access

The public site uses [the production domain](https://untangle-team.vercel.app/) for the canonical URL, sitemap and [1200 × 630 sharing card](../public/untangle-share.jpg). Only the guest landing and welcome page opt in to indexing. Login and workspace pages inherit noindex. The app supplies icons, robots.txt, sitemap.xml and the sharing card without session checks.

Keep all three Business Hub aliases attached to production. The [proxy](../src/proxy.ts) redirects page GET and HEAD requests from those exact hosts to the canonical domain with HTTP 308, preserving the path and query. API calls, form submissions and recovery callbacks and steps stay on their original host. Sessions are host-specific, so users may need to sign in again. When moving domains, update [site.ts](../src/features/landing/site.ts), the legacy host list and the [password recovery allowlist](SUPABASE.md#password-recovery).

The proxy still requires authentication for business pages and APIs. It rewrites unknown guest URLs to a fixed missing page for the localized 404. Keep [workspace paths](../src/workspace-path.ts) in sync with new modules for login redirects and the client data loader. The public 404 never needs business data. Response headers restrict framing, MIME sniffing and cross-origin referrer details.

## Motion and team

The orange knot is a continuous SVG stroke inspired by the supplied drawing. Its [11-second cycle](../src/app/wordmark.css) is shared by the public navigation, login and workspace. Its five cubic segments ripple, straighten under the name and coil again. Hover or keyboard focus draws the thread into an underline in up to 680 ms and holds it there. Leaving or blurring the mark winds the thread back and resumes the idle loop. Reversals continue from the current pose. Reduced motion keeps the knot static.

A vertical swipe, wheel gesture or arrow key starts one chapter transition. The four transitions take 2.7, 1.68, 2.04 and 2.7 seconds respectively. Sustained wheel input can advance again once the current transition finishes. Extra events during a transition never queue up or accelerate playback. Reversing the wheel returns smoothly from the current frame. The story filters diagonal drift and small inertial tails. Scrolling past the last stop releases the document. A large upward wheel movement from below re-enters at the final scene. Reduced motion uses discrete steps.

Automatic playback follows the same timeline at 24% speed and takes 38 seconds. Seven cards fall, bounce and hang around the owner before the office fades into the crew. In “Zjednodušení”, the Untangle logo appears in a knot of six strands. An AI agent reads dimensions from the inquiry, the manual spreadsheet step is crossed out and disappears, and the stock and price data feed the draft directly. Card positions, thread curves and the strike follow the same reversible timeline. Reduced motion shows the tangled and resolved states at successive stops.

The progress bar advances to “Tvá práce?” when the draft is ready for review. The visitor checks the price, adjusts the date for the stock shortage and decides whether to send the offer. This is an illustration only. Access controls and stored data are unchanged.

The crew appears from left to right as Standa, Roman, Lukyn and Mára. Roman appears in the pricing illustration. The tattoo design and watch band color are illustrative.

## Artwork

The built-in ImageGen tool generated all four illustrations. The files are encoded as WebP and imported statically for local delivery. The office characters are fictional. The team illustrations are stylized interpretations based on the supplied references. The photographs stay outside this repository. Manrope and Caveat are served locally from the Fontsource packages.

### [chaos.webp](../src/features/landing/art/chaos.webp)

Original illustration.

Use case: illustration-story. A high end hand drawn satirical editorial comic illustration, standalone artwork for a Czech website, square composition, full bleed. The Monday from hell at a small office. In the center foreground a single stressed Czech small business owner about forty, very tousled dark hair, short stubble, white button-down rolled sleeves and loosened bright vermilion orange tie, both hands clutching the sides of his head with his elbows on his desk. Funny wide exhausted eyes, desperately peering at his laptop, expressive relatable face. Behind him slightly higher on the left a woman with glasses and hair in a bun at another desk holding her forehead, on right a younger male coworker also clutching his head. All three are overwhelmed. Above the central head a bold expressive messy looping tangle of brilliant orange freehand marker lines floats like a comic thought cloud, tails spiralling wildly through the office. Several loose sheets of paper flying in the air. High piles of files, sticky notes, open dark laptop, bright orange mug in foreground. Deep atmospheric contemporary office receding into shadows, pale backlit venetian blinds in center. Gorgeous detailed confident black ink graphic novel linework with scratchy hatching, cinematic chiaroscuro, screen print grain on paper, painterly ink washes. Strict limited palette of nearly black charcoal, cool slate-gray, warm ivory paper and vivid orange-red pops. Mostly dark, with creamy highlights on faces, sleeves and sheets of paper. Composition: hero face large and centered at x=50%, y=51%, clear silhouette and readable emotion. Keep all faces in the middle 60 percent of frame. Strong dark vignette with the edges fading into charcoal black especially on the right, bottom and corners. Fill the image. No text, no legible letters or numbers anywhere, no speech bubbles, no typography, no border, no UI, no logo.

### Original [posila.webp](../src/features/landing/art/posila.webp)

Reference image was chaos.

The supplied image is style reference only. Draw the next action panel in this exact same comic. New full-bleed illustration, horizontal landscape 3:2 aspect ratio. EXACTLY FOUR different Czech male adult friends in their thirties, a crew of tech guys, racing towards us heroically as an ensemble, bursting into a chaotic office to the rescue, comically determined, confident grins. Dynamic foreshortening, all four characters facing the camera, shoulder-to-shoulder, all at the SAME level and scale so their faces are arranged in a perfectly horizontal row with generous space separating heads. Left to right, at 15%, 38%, 62% and 85% of the width: 1) guy with short tidy dark hair, short dark beard and a black T-shirt; 2) grinning athletic guy, tousled quiff brown hair clean shaven wearing a vivid vermilion orange hoodie; 3) clever nerd with black round glasses, curly dark brown hair, black overshirt and white T-shirt carrying a closed laptop tucked under one arm; 4) shaved head tough man with a thick beard wearing black hoodie. They all sprint, leaning into the wind, pumping arms, visible down to thighs, legs in motion. Dramatic white scratchy horizontal energy speed lines on dark edges, loose white sheets of paper and looping orange electric cable whipping through the space around them. Bold cinematic splash panel. Strongly backlit by office windows, edges of frame vignette to inky black. Same dark charcoal, ivory paper highlights, energetic bright orange accents, detailed scratchy hatching, natural facial features, screen print grain, vintage hand inked comic as image. No other characters, no office worker with tie, no one seated, no hands on head. No words, no badges or lettering, no logo, no numbers, no speech bubbles, no typography, no border.

### [klid.webp](../src/features/landing/art/klid.webp)

Reference image was chaos.

The supplied image is style and character reference. Illustrate the final panel of the exact same comic. New full bleed square art. Same Czech business owner, hair still messy, face with light stubble, white shirt sleeves rolled up and a loose orange necktie, same two colleagues and office, same camera angle as reference. But today the work is all sorted and they are all HAPPY and relaxed! Center owner leaning back in his office chair with one arm behind his head and the other hand lifted holding a single vivid orange ceramic mug of coffee in a toast, an extremely satisfied slightly cheeky grin on his face, relaxed. The backlit man and woman with glasses in background are happy and smiling at each other over a calm well organized office with no paper flying. The desk is clean with a closed laptop and a single neat stack of papers. Golden morning light through the venetian blinds behind the characters, potted plant. Bold chiaroscuro, charcoal black vignette on all sides. Same detailed comic book style with vintage hand inked hatching and grain with limited charcoal black, warm ivory, vivid vermilion orange spot color. No messy scribble above head, no wires, no flying sheets, no clutter. No words, no letters, no numbers, no logos, no speech bubbles, no typography or border.

### Original [cena.webp](../src/features/landing/art/cena.webp)

Reference images were klid and posila, in that order.

Use the two supplied comic images as character and style references. Create a NEW wide 3:2 horizontal comic panel for a Czech website's pricing section. Exact same visual style, characters and palette. Medium close two shot. The relaxed smiling owner with messy black hair, white shirt sleeves rolled up and loose orange necktie from reference 1 is sitting, in profile from the left, explaining a routine piece of work on a dark laptop at his office desk. The clean shaven young consultant in the bright orange hoodie and brown quiff from reference 2 is standing behind him, leaning over his shoulder with a friendly smile and paying close attention. They look at the same laptop to the right, with a pen and single open notebook on the table and the orange coffee mug. Just those two adult men, no other people. They are figuring it out together, easygoing, not silly, relaxed human expressions. Three-quarter view from table height. Background the same office with bright backlighting through blinds. Deep charcoal black vignette fading ALL sides, angled speed lines, strong shadows, energetic natural hand-drawn black ink hatching, retro screenprint comic on ivory paper, only warm ivory white, dark charcoal black and vivid vermilion orange pops. Full bleed, no frames. No writing or legible text anywhere, no numbers, no logos or speech bubbles. No messy scribble or chaos.

## Earlier ImageGen edits for Untangle

The two original panels are preserved in Git revision `c737551`. The built-in ImageGen tool edited each panel separately, using the corresponding original as its edit target. The results of the following edits are preserved in Git revision `e9ebaaf`.

### [Team](../src/features/landing/art/posila.webp)

Edit the supplied comic panel in place. Preserve the exact wide 3:2 composition, four adult men in their existing positions sprinting straight toward us in a chaotic office. Same dark scratchy hand-drawn ink art, scratchboard grain, cinematic backlight, orange cable, papers, confident expressions, clothing and camera angle. Correct the FOUR characters from left to right with these very specific localized edits:
1. Far left, black T-shirt: give him very short dark crew cut hair, completely clean shaven smooth face and bare wrists, remove all his beard, moustache, stubble and watch.
2. Second from left wearing the bright orange hoodie: much shorter neat brown crop haircut with faded sides, add a small distinct thin dark moustache on his upper lip, otherwise clean shaven. Keep his huge grin and orange hoodie.
3. Third, carrying laptop over a white T-shirt and black overshirt: REMOVE THE GLASSES completely, his eyes are unobstructed. Shorter softly wavy brown hair, short sides, no glasses, no beard or moustache.
4. Far right, keep the same bald shaved head, thick full dark beard and black hoodie. Roll up his sleeve and place a bold highly visible black geometric tattoo sleeve on his visible front forearm, plus an Apple Watch Ultra with a silver rounded rectangular titanium case, black glass face and orange sports strap around that same wrist, drawn large enough to see. Make sure both watch and tattoo clearly visible on the rightmost man, no watch on anyone else.
Keep faces readable and equally spaced, each hand anatomically natural, no letters, words, labels, logos or borders. Exactly four men.

### [Pricing](../src/features/landing/art/cena.webp)

Edit this exact wide 3:2 hand-inked comic image in place. Only change the standing man in the bright orange hoodie leaning over the boss's shoulder. Give him very short neat brown crop haircut with faded sides and a small distinctive thin dark moustache on his upper lip, otherwise clean shaven. Keep his big warm grin, orange hoodie and same face. Preserve the seated boss, entire composition and camera, window lighting, colors and brushwork, screen print grain, hands, desk, mug and laptop. No text.

## Current artwork

The new [team](../src/features/landing/art/posila.webp) uses the opening office scene as the reference for the hatching, palette and lighting. Standa wears a black cap, Roman wears an orange hoodie, Lukyn is the tallest and carries the laptop, and Mára wears a knit hat and sports watch. [Pricing](../src/features/landing/art/cena.webp) uses the same character design for Roman. The captions remain HTML. Only the two finished WebP illustrations are shipped.
