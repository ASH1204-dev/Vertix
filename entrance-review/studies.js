const studies = {
 current:{
  name:'Undercurrent',theme:'sakura',at:[0,.26,.555,1],
  colors:['#001823','#00505A','#B4EFE1','#EDFDF5','#FF9B70'],
  line:'A shoal slips through the word as the waterline falls.',
  type:'Custom lowercase monoline. The crossbar of the t flows into the i. A single coral dot picks up the colour of a few fish.',
  captions:['A shoal moves below the name.','Letters float off their baseline.','The water drains below the headline.','Sakura Horizon'],
  motion:'The fish move independently of scroll. The first scroll pulls their path through the name. As the letters drift apart, the surface recedes in a shallow wave. The navigation appears first, then the headline and upload controls.',
  technique:'Scrub six inline SVG groups and one wave clip with ScrollTrigger. Draw the shoal in a single transparent canvas, using a seeded path per fish. Keep the water photograph on a separate layer.',
  cost:'Highest of the three. The 1.82 MB source image is inexpensive to move, but 205 fish and a changing edge require continuous drawing. Cap ambient updates at 30 fps and stop drawing when hidden.',
  phone:'Use the brighter left crop of the surface. Reduce the shoal to 96 fish, flatten the crest and widen the word to 68% of the screen.',
  verdict:'The calmest opening. The shared darkness with Sakura Horizon makes the handoff especially convincing. The ocean is less specific to Vertix, and the fish are the first thing I would simplify on slower phones.'
 },
 swift:{
  name:'Paper Swift',theme:'bauhaus',at:[0,.26,.555,1],
  colors:['#EF3905','#FFF8E8','#F8C4A7','#4B7598','#200F18'],
  line:'A line leaves the pen and becomes a flight path.',
  type:'Custom mixed-case pen lettering. An oversized loop in the V balances the bird. The final stroke of the x breaks into the trail that follows its tail.',
  captions:['The x traces the bird’s flight.','A corner of ruled paper turns.','The fold carries the bird offscreen.','Bauhaus'],
  motion:'The bird drifts up and right as the pen line slips left. A page corner turns from the upper left, exposing the same blue ruling as the wings. Its diagonal clears the headline, then the rest of the page.',
  technique:'Drive the front and back of the fold from the same diagonal with two polygon clips. Use a narrow gradient with ruled lines on the reverse. Animate the stroke offset on a single SVG path.',
  cost:'Lowest expected cost. One 2.18 MB desktop plate or 2.04 MB phone plate, one SVG and two straight clips. A CSS strip can replace the prototype’s canvas fold in production.',
  phone:'Use a separately composed portrait illustration. Put the bird above the lettering and bend the trail vertically. A steeper fold clears the centre without crowding the name.',
  verdict:'My pick for Vertix. The bird, notebook ruling and pen trace all come from the same sheet. The transformation belongs to a document tool, and the angled fold stays legible in reverse. The bright orange is the tradeoff, especially before Sakura Horizon.'
 },
 iris:{
  name:'Iris',theme:'sakura',at:[0,.145,.44,1],
  colors:['#E8DAFE','#291365','#8579FF','#FB5029','#FFF0DC'],
  line:'The dot of the i opens like a flower.',
  type:'Fraunces Variable at 390 weight, optical size 25, softness 100 and WONK 1. A separate vermilion dot over a dotless i becomes the aperture.',
  captions:['Translucent petals frame the word.','The dot becomes a window.','The opening finds the headline.','Sakura Horizon'],
  motion:'The dot moves toward the headline as it opens. Three soft, slightly offset contours rotate around the same centre. The petals move outward, leaving the website at its natural scale.',
  technique:'Measure the dot after font load. Drive one organic clip from a sampled curve and draw the coloured rims on the same boundary. Recalculate its destination on resize. A circular clip is the fallback.',
  cost:'Moderate. A 1.90 MB source image and a 121 KB variable font. The 144-point clip and three rims cost most during the scrub. Cache the path at rest and reduce the sample count on phones.',
  phone:'Shift the folds to the upper right and lower left. Set the title at 24vw and move the opening towards 40% of the viewport height, preserving the existing compact headline.',
  verdict:'The strongest typographic transition. The dot gives the eye a precise place to follow. The aperture briefly crops the homepage copy, so I would test slow scrolling before committing to it.'
 }
};
const themeNames={sakura:'Sakura Horizon',bauhaus:'Bauhaus'};
