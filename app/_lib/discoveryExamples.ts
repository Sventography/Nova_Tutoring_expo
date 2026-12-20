// Lessons without a dedicated instrument let learners change one choice and
// compare two outcomes. These examples are independent of Explore Practice.
type Scene = readonly [button: string, illustration: string, caption: string];
type Pair = readonly [Scene, Scene];
const examples: Record<string, Pair> = {
  "film-sound": [
    ["Before", "🤫  🚪", "The fan goes quiet. Then the door opens. What made it stop?"],
    ["After", "🚪  🤫", "The door opens. The fan cuts out. Did someone switch it off?"],
  ],
  "film-framing": [
    ["Close-up", "🪑", "A single empty chair fills the frame."],
    ["Wide shot", "🪑  🧳  🚪", "The suitcase beside the door suggests a departure."],
  ],
  "film-continuity": [
    ["Keep direction", "🚲 →     🚲 →", "On either side of the cut the cyclist travels right."],
    ["Reverse", "🚲 →     ← 🚲", "The second shot can make the cyclist seem to turn around."],
  ],
  "film-montage": [
    ["One afternoon", "☀️  ⚽  🌇", "The friends play from lunch until sunset."],
    ["A year", "🌱  ⚽  🍂  ☃️", "The same field changes with the seasons."],
  ],
  "film-foley": [
    ["Close on a tree", "📄  🍂", "Soft paper crinkles as dry leaves rustle."],
    ["Close on a gift", "📄  🎁", "The same crinkle sounds like unwrapping."],
  ],
  "film-pace": [
    ["Long take", "🫖", "Watch the tea steep in one uninterrupted shot."],
    ["Quick cuts", "🔥  🫖  ☕", "Heat, pour, sip. The wait disappears between cuts."],
  ],
  "film-palette": [
    ["Warm", "🟥  🟧  🟨", "Repeat sunset colors across the walls, lamp and rug."],
    ["Cool", "🟦  🟪  ⬛", "Indigo walls and dark shadows change the mood."],
  ],
  "art-negative": [
    ["Look at the legs", "┃     ┃", "Two dark chair legs frame a gap."],
    ["Look between", "┃ ▉ ┃", "Imagine filling the gap. What shape fits between the legs?"],
  ],
  "art-palette": [
    ["At noon", "🟦  🟩  🟨", "Blue sky, green hills, yellow fields."],
    ["At dusk", "🟪  🟥  🟧", "Keep the same forms and swap the colors."],
  ],
  "art-perspective": [
    ["From above", "║     ║", "From directly overhead, straight road edges stay parallel."],
    ["From the road", "╱  •  ╲", "At ground level the edges appear to aim toward one distant point."],
  ],
  "art-texture": [
    ["Metal", "▬  ✦  ▬", "A sharp highlight interrupts long smooth bands of gray."],
    ["Bark", "〽  ∕  〽  ∕", "Broken strokes suggest rough ridges and cracks."],
  ],
  "art-composition": [
    ["Left", "🟡  ⚫  ⚫", "Which circle catches your eye?"],
    ["Right", "⚫  ⚫  🟡", "The bright shape changes where you look first."],
  ],
  "art-symmetry": [
    ["Mirror", "◆  ●  │  ●  ◆", "Each side mirrors the other."],
    ["Change one", "◆  ●  │  ▲  ◆", "A triangle replaces one circle. Can you spot the broken match?"],
  ],
  "art-layers": [
    ["Thin glaze", "🍃", "A transparent yellow glaze lets the blue drawing beneath show through, suggesting green."],
    ["Opaque coat", "🟨", "A thick opaque layer hides the drawing beneath."],
  ],
  "music-octave": [
    ["Starting note", "A₃   220 Hz", "The string vibrates 220 times each second."],
    ["One octave up", "A₄   440 Hz", "Twice as many vibrations fit in the same second."],
  ],
  "music-rhythm": [
    ["On 1 and 3", "●  ·  ●  ·", "Tap ONE two THREE four."],
    ["On 2 and 4", "·  ●  ·  ●", "Tap one TWO three FOUR. Keep the speed steady."],
  ],
  "music-timbre": [
    ["Pluck", "🎸  A", "A clear attack gives way to a fading sound."],
    ["Hum", "🎤  A", "The same pitch can stay steady on a breath."],
  ],
  "music-dynamics": [
    ["Crescendo", "·  •  ●  ⬤", "Imagine each note getting louder."],
    ["Diminuendo", "⬤  ●  •  ·", "The notes fade, keeping the same tempo."],
  ],
  "music-tempo": [
    ["60 BPM", "●     ●", "Two taps in two seconds, one each second."],
    ["120 BPM", "●  ●  ●  ●", "Four taps in two seconds, one every half second."],
  ],
  "music-motif": [
    ["Even", "C   E   G", "Give each note one beat."],
    ["Stretch the end", "C  E  G——", "Play the same pitches and hold the last one longer."],
  ],
  "music-meter": [
    ["Triple", "● · ·   ● · ·", "Count ONE two three twice."],
    ["Quadruple", "● · · ·   ● · · ·", "Count ONE two three four twice."],
  ],
  "music-inversion": [
    ["Root position", "C₄   E₄   G₄", "C is the lowest note in this C major chord."],
    ["First inversion", "E₄   G₄   C₅", "Move C up an octave and E becomes the bass."],
  ],
  "music-rest": [
    ["Four taps", "●  ●  ●  ●", "Tap on every beat."],
    ["Rest on 3", "●  ●  ○  ●", "Keep counting but leave the third beat silent."],
  ],
  "space-light": [
    ["Nearby star", "⭐  4 ly  🌍", "We see light sent out four years ago."],
    ["Distant star", "⭐  100 ly  🌍", "The light arriving today began its trip a century ago."],
  ],
  "space-phases": [
    ["First quarter", "🌓", "From Earth we see half the visible disk lit."],
    ["Full Moon", "🌕", "Two weeks after new Moon, we see nearly the whole sunlit side."],
  ],
  "space-eclipse": [
    ["Solar", "☀️  🌑  🌍", "The Moon casts a shadow on part of Earth."],
    ["Lunar", "☀️  🌍  🌕", "The Moon passes through Earth’s shadow."],
  ],
  "space-seasons": [
    ["June", "☀️  🌍", "The Northern Hemisphere tilts toward the Sun and gets longer days."],
    ["December", "🌍  ☀️", "Six months later the Southern Hemisphere tilts toward the Sun."],
  ],
  "space-spectra": [
    ["Sample A", "│  ││       │", "The two close lines in this imaginary spectrum are on the left."],
    ["Sample B", "│       ││  │", "The close lines moved. These patterns do not match."],
  ],
  "space-lightyear": [
    ["One light-year", "⭐  1 ly  🔭", "Light crosses this distance in one year."],
    ["Ten light-years", "⭐  10 ly  🔭", "Ten times the distance means ten years in transit."],
  ],
  "space-transit": [
    ["Clear view", "☀️", "The telescope sees the full stellar disk."],
    ["Planet crosses", "🌘", "A planet blocks some starlight and the measured brightness dips."],
  ],
  "space-galaxy": [
    ["Star system", "☀️  🪐", "A star and its planets form one small system."],
    ["Zoom out", "🌌", "Billions of stars can share a galaxy with gas and dust."],
  ],
  "astro-history": [
    ["A traveler", "✨  ⛵", "An imaginary sailor sees a sail in a star pattern."],
    ["A farmer", "✨  ⛰️", "The same stars remind someone else of a mountain."],
  ],
  "astro-calendar": [
    ["Today", "🌑", "Start a record at the new Moon."],
    ["About 15 days later", "🌕", "The Moon is full. Keep observing until another new Moon."],
  ],
  "astro-zodiac": [
    ["Sky calendar", "✨  📅", "A fictional community names months after star patterns."],
    ["Farm calendar", "🌱  📅", "Its neighbors use seasonal planting symbols instead."],
  ],
  "astro-constellations": [
    ["A crown", "★  ★  ★  ★  ★", "Imagine five points on a royal crown."],
    ["A bridge", "★  ★  ★  ★  ★", "Picture the same five stars as lanterns across a bridge."],
  ],
  "astro-precession": [
    ["First view", "↖  🌍", "Imagine the top of Earth’s spin axis pointing toward a star."],
    ["Thousands of years later", "🌍  ↗", "Its slow wobble moves the pole toward different stars."],
  ],
  "astro-seasons": [
    ["Long daylight", "🌅  ☀️  🌇", "An imaginary village schedules a long outdoor fair."],
    ["Short daylight", "🌅  🌇", "Its calendar moves the fair indoors before dusk."],
  ],
  "astro-lunar": [
    ["One cycle", "🌑  🌕  🌑", "About 29½ days pass between new Moons."],
    ["Three cycles", "🌑  🌑  🌑  🌑", "Three intervals take about 88½ days, slightly under 90."],
  ],
  "astro-symbols": [
    ["Night watch", "🦉  🌙", "An owl stands for staying alert in one invented tale."],
    ["A library", "🦉  📚", "In another tale the owl symbolizes learning."],
  ],
  "astro-evidence": [
    ["Vague", "🌦️  ?", "“The weather will change soon.” What would count as a miss?"],
    ["Testable", "🌧️  ≥ 1 mm", "“Our rain gauge will collect at least 1 mm tomorrow.” Check it at the end of the day."],
  ],
  "astro-almanacs": [
    ["Observation", "🌕  📖", "The writer recorded a full Moon on the 12th. We can check that date."],
    ["Folklore", "🌕  🍀", "A story about moonlight bringing luck tells us about belief."],
  ],
  "science-ice": [
    ["Floating ice", "🧊  🌊", "Ice forms a surface layer that slows heat loss from the lake."],
    ["If ice sank", "🌊  🧊", "New water would be exposed to cold air and could freeze in turn."],
  ],
  "science-waves": [
    ["Air", "🔊  )))  👂", "Air particles pass a pressure disturbance along."],
    ["Vacuum", "🔊     👂", "With no material to vibrate, sound cannot cross the gap."],
  ],
  "science-light": [
    ["Before the prism", "⚪  △", "The incoming beam looks white."],
    ["After the prism", "△  🌈", "Different wavelengths leave at different angles."],
  ],
  "science-force": [
    ["Smooth floor", "⚽  ⟶", "Less rolling resistance lets a ball coast farther."],
    ["Rough rug", "⚽  →", "From the same starting speed, the ball stops sooner."],
  ],
  "science-density": [
    ["Solid steel", "🌊  ◼", "A compact block sinks before it can displace its weight in water."],
    ["Hollow hull", "🚢", "The same mass spread around an empty space can push enough water aside to float."],
  ],
  "science-heat": [
    ["Metal", "🥄  🍵", "Energy travels quickly along the metal handle."],
    ["Wood", "🪵  🍵", "A wooden handle warms more slowly under the same conditions."],
  ],
  "science-plants": [
    ["Matter", "💧  CO₂  🌱", "Water and carbon dioxide supply atoms for plant sugars."],
    ["Energy", "☀️  🌱", "Light provides the energy to build those sugars."],
  ],
  "science-mixtures": [
    ["Sand", "🪨  💧", "Grains larger than the filter openings stay behind."],
    ["Dissolved salt", "🧂  💧", "Dissolved ions pass through a paper filter with the water."],
  ],
  "science-variables": [
    ["Change two things", "🌱  ☀️  💧", "If both water and light change, what caused the difference?"],
    ["Change only light", "🌱  ☀️", "Keep water, soil and plant type alike to isolate the effect of light."],
  ],
  "math-fractions": [
    ["Halves", "◼  ◻", "One of two equal sections is shaded."],
    ["Quarters", "◼ ◼ ◻ ◻", "Two of four equal sections give the same fraction."],
  ],
  "math-rates": [
    ["Trip A", "12 ÷ 2 = 6", "12 km in 2 hours averages 6 km per hour."],
    ["Trip B", "15 ÷ 3 = 5", "15 km in 3 hours goes farther at a lower average speed."],
  ],
  "math-symmetry": [
    ["Fold sideways", "→  ▯  ←", "The left and right edges meet across the vertical center line."],
    ["Fold upward", "↑  ▭  ↓", "The top and bottom match across the horizontal center line."],
  ],
  "math-patterns": [
    ["One group", "🔴 🔵 🔵", "Red, blue, blue is the repeating unit."],
    ["Repeat", "🔴🔵🔵 🔴🔵🔵", "After two blues the next group starts with red."],
  ],
  "math-percent": [
    ["Out of 20", "5 ÷ 20 = ¼", "Five shaded tiles cover a quarter of the set."],
    ["Out of 100", "25 ÷ 100 = ¼", "Multiply both numbers by five. The same share is 25%."],
  ],
  "math-average": [
    ["Mean", "60 ÷ 5 = 12", "For 2, 3, 4, 5 and 46, the largest value pulls the mean upward."],
    ["Median", "2   3   ❹   5   46", "The middle value in order is 4."],
  ],
  "math-geometry": [
    ["Four hinges", "▭  →  ▱", "Four hinged sides can lean while keeping their lengths."],
    ["Add a brace", "◩", "A fixed diagonal makes two rigid triangles."],
  ],
  "math-graphs": [
    ["Slow fill", "1 L → 2 L", "One extra liter in one minute gives a gentle slope."],
    ["Fast fill", "1 L → 4 L", "Three extra liters in the same minute give a steeper line."],
  ],
  "history-sources": [
    ["At the entrance", "🎟️  🎪", "A ticket seller remembers a crowd at noon."],
    ["At the stage", "🎶  🎪", "A musician remembers empty seats that morning. Could both be right?"],
  ],
  "history-map": [
    ["River crossing", "🌊  🌉  🛒", "Travelers gather at the bridge. A market can reach people passing through."],
    ["Mountain pass", "⛰️  🛒", "A pass brings merchants together but winter may close the road."],
  ],
  "history-chronology": [
    ["With no dates", "🏫  🌉  🏘️", "A school, bridge and village appear in a town record."],
    ["Reveal the dates", "🏘️  🌉  🏫", "Village founded in 1802, bridge built in 1825, school opened in 1831."],
  ],
  "history-artifacts": [
    ["Shape", "☕", "The handle might tell us how someone held the cup."],
    ["Repair", "☕  🧵", "A mended crack raises another question. Why was it worth saving?"],
  ],
  "history-trade": [
    ["Upstream", "⛵  🧂", "A port sends salt inland by boat."],
    ["Downstream", "⛵  🧶", "The boat returns with yarn and a new way to weave it."],
  ],
  "history-agriculture": [
    ["At harvest", "🌾  🌾  🌾", "A community gathers more grain than it needs today."],
    ["In winter", "🏠  🌾", "A dry storehouse can help feed people between harvests."],
  ],
  "history-printing": [
    ["Copy by hand", "✍️  📄", "Each new page calls for another round of writing."],
    ["Print", "📄  📄  📄", "One prepared block can make many copies."],
  ],
  "history-oral": [
    ["Child", "🎪  🎈", "“I remember the balloons at the gate.”"],
    ["Performer", "🎪  🎻", "“I remember tuning before the rain.” Their roles shaped what each remembered."],
  ],
  "history-causes": [
    ["Travel", "🛤️  🏘️", "A rail link makes reaching town easier."],
    ["Jobs", "🏭  🏘️", "A new mill attracts workers. Both changes can help explain growth."],
  ],
  "history-maps": [
    ["Walking", "🚶  🌳", "Footpaths and park entrances stand out."],
    ["Deliveries", "🚚  🏪", "The same town needs a map showing truck routes and loading spaces."],
  ],
  "tech-search": [
    ["Guess 50", "51 … 100", "The hidden number is higher than 50. Half the numbers are gone."],
    ["Guess 75", "51 … 74", "It’s lower than 75. Can you cut the range in half again?"],
  ],
  "tech-binary": [
    ["Place values", "8   4   2   1", "Each place is worth twice the one on its right."],
    ["Make five", "0   1   0   1", "Turn on the places worth four and one."],
  ],
  "tech-compression": [
    ["Original", "AAAAABBB", "Count how often each letter repeats in a row."],
    ["Pack runs", "5A  3B", "A count and a letter let you restore each run."],
  ],
  "tech-networks": [
    ["Direct", "A → B → E", "The message reaches E in two hops."],
    ["Detour", "A → C → D → E", "If B is unavailable, an alternate route takes three hops."],
  ],
  "tech-debug": [
    ["One too many", "1  2  3  ④", "A list has three items. Requesting the fourth fails."],
    ["Limit to length", "1  2  3", "Stop after the third item, the last one in this list."],
  ],
  "tech-encryption": [
    ["Plain text", "CAT", "Move each letter one place forward in the alphabet."],
    ["Toy cipher", "DBU", "Move each letter back to read the word. This puzzle cannot protect private messages."],
  ],
  "tech-accessibility": [
    ["Color alone", "🔴", "Does the dot mean an error or a recording?"],
    ["Add a label", "⚠  Name missing", "An icon and words explain what needs attention."],
  ],
  "tech-sampling": [
    ["Two samples", "•           •", "Two measurements in a second can miss a quick change between them."],
    ["Six samples", "• • • • • •", "More measurements across the same second can capture finer changes."],
  ],
  "writing-dialogue": [
    ["Words", "“I’m fine.”", "What does the speaker want us to believe?"],
    ["Add an action", "“I’m fine.”", "He folded the rejection letter until it fit under his thumb."],
  ],
  "writing-character": [
    ["One reason", "👛  💌", "She returned the wallet because she recognized the family photo."],
    ["Another reason", "👛  👀", "She returned the wallet because the cashier was watching."],
  ],
  "writing-tension": [
    ["A question", "📱", "Will her brother text back?"],
    ["Add a deadline", "📱  🚂", "The train doors start to close. She checks again."],
  ],
  "writing-symbol": [
    ["At home", "🧣  🏡", "The scarf still smells like her mother’s kitchen."],
    ["On the road", "🧣  🗺️", "The first thing she packed for her new life was the scarf."],
  ],
  "writing-setting": [
    ["Station", "🚉", "“Stay.” The announcement swallowed the word."],
    ["Garden", "🌿", "“Stay.” Even the gardener looked up."],
  ],
  "writing-revision": [
    ["First draft", "🔑  🧤  📕", "A key, a glove and a book lay on the desk. The door was locked."],
    ["Cut distractions", "🔑", "One key lay on the desk. The door was locked."],
  ],
  "writing-theme": [
    ["One plot", "🚲", "Two friends take turns teaching each other to repair a wheel."],
    ["Another plot", "🌱", "A gardener waters a bare patch each day until a shoot appears. Where do you see patience in both?"],
  ],
};

export function exampleFor(id: string): Pair | undefined {
  return Object.prototype.hasOwnProperty.call(examples, id) ? examples[id] : undefined;
}
