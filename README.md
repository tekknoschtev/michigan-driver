# Michigan Driver

A browser demo: drive a 2015 Tesla Model S or a 2021 Honda CR-V Hybrid around sprite-stacked Lansing, East Lansing, Okemos and Haslett (with Lake Lansing), with the Michigan State University campus in the middle.

**Play:** double-click `index.html`. No install, no server, works offline.

WASD or arrows drive, Space drifts, Shift boosts, F takes the nearest vehicle (parked or moving), C brings back your own car, H sounds the horn, wheel or +/- zooms, Q and E turn the camera a quarter turn, J opens missions, Tab opens the full map, 1, 2, 3 and 4 change the time, season, weather and local event, L toggles labels, R puts you back on a road, M mutes the sound, Esc opens the garage.

Drifts, near misses and smashing things score points and refill the boost. Doing them back to back builds a chain that multiplies the score. Trees and buildings are solid; parked cars get shoved. The best score is kept in the browser.

Traffic keeps to the real roads, stops at lights and takes turns at junctions. Dodging it scores; hitting it hard knocks a car loose until its driver recovers. There are 28 vehicle types, including a motorcycle, a sport bike, a moped and a bicycle. Picking a new starting place in the garage puts every car back and returns you to your own.

## What is real and what is guessed
- Roads, footprints, water, paths and about 4,000 individual trees come from OpenStreetMap (ODbL, credit required and shown in the garage).
- Lane counts, lanes each way and centre turn lanes come from OpenStreetMap where it has them. Streets without a count are drawn with two lanes, or one for narrow one-way ramps. Small residential streets have no painted lines.
- Most building heights are estimates. OSM has floor counts for about 1,200 of roughly 27,600 buildings. Edit the `HALLS` table in `tools/build_map.py` to correct a building, then rebuild.
- What a building is (dorm, academic, house, shop, apartments, solar roof) comes from OSM. Its wall colour, window pattern, door, dormers and shop signs are guesses in `looks.js`. To correct one, add it to `NAMED` there.
- Roofs are gabled or hipped where OSM says so, otherwise generated. Yard trees and woodland trees are generated.
- Hand-made: Spartan Stadium, Beaumont Tower, the Spartan statue, The Rock, the power plant stacks and the water tower. In Lansing and Okemos: the Capitol dome, the top of Boji Tower, the three Eckert stacks, Jackson Field's diamond and lights, and the Meridian clock tower. All modelled by eye. Potter Park Zoo has its own section below.
- Anything taller than 30 m is drawn shorter than life, so towers don't hide whole blocks. Which road passes over which comes from OpenStreetMap; how high it goes, and which freeways are sunken, is worked out (see Bridges, ramps and sunken freeways).
- Bushes, benches, trash cans, cones, snowbanks, snowmen, most signs and every parked car are invented. `game.js` places them along the real roads, paths, walls and parking lots.
- Traffic, its speeds, the light timing and the campus bus livery are invented. Everything except the Tesla and CR-V is generic, with estimated numbers.
- For the Tesla and CR-V, car length, width, height, weight, power and 0-60 are published figures. Values marked `est` in `cars.js` (grip, drag, regen strength, CR-V top speed) are tuning guesses. The Tesla is assumed to be an 85D.

## Building types and signs
`use_of` in `tools/build_map.py` works out what about 1,100 buildings are (church, school, restaurant, bank, gas station and so on) from OpenStreetMap tags, the businesses inside them and, where those are missing, the name. The rest keep a general look for their size and setting. `USE` in `looks.js` sets each type's walls, windows and ground floor; `crown` in `game.js` adds steeples, domes, flags, chimneys, neon and signs. The sign pictures are drawn in `signs.js`. They show the kind of business, never a real logo. `tools/types_report.py` lists what was found.

## The year
The title screen offers a year or Free Play. A year starts on a random day at a random spot in town, on foot, with one ordinary vehicle nearby. Your own cars wait outside Alumni Memorial Chapel (`HOME` in `game.js`), and any you leave across town are back there when you sleep or when you come to the Chapel (`carsHome`). That last part is true in Free Play too. `await CHAPEL()` from `tools/chapel.js` checks it.

`year.js` holds the calendar: twelve months of one week each, with an hour every 30 seconds, so a year is about 17 hours of play. Sunrise and sunset are Lansing's real ones for each month, and each month has its own mix of weather. Events are in the `AGENDA` list. The clock slows down for them, so each lasts at least 6 minutes (`long` sets another length). Z, or a tap on the date, opens the calendar, where you can sleep until morning, the next event or the next month.

The year is saved in the browser every 10 seconds and when you leave. Free Play is the old menu: any vehicle, place, season and weather, with nothing saved but your collection. `node tools/test_year.js` checks the calendar, and `await YEAR()` from `tools/year.js` plays through it in the page.

## Things to smash and do
`KIND` in `game.js` lists everything loose, with its size and points. `dress` places things that suit the building beside them: picnic tables by restaurants, tires by garages, hay by barns, mailboxes along residential streets. Ramps stand on verges and in large parking lots with a clear run on both sides. Gas pumps explode and set off their neighbours. Stopping under a gas station roof, or at a car wash, fast food place or cafe refills the boost. All of these positions are invented.

## Two wheels
`two: true` in `cars.js` marks a vehicle with a rider. Bicycles wait at the map's real bike racks and keep to the edge of smaller streets, where traffic goes round them. Motorcycles are rare in winter. A hard knock throws you off for a moment. Hitting a rider scores nothing and ends your chain; they always jump clear.

## One of a kind
Ten vehicles exist only once, each parked at a spot that suits it (`ONEOFF` in `cars.js`). They never turn up in traffic, they twinkle until you have driven them, and the collection gives a hint for each. Leave one behind and it goes back to its spot. Once found, its spot is marked pink on the map. The moon rover floats over jumps (`float`), and the ice cream cow is only out in spring and summer. The homecoming float is only there on homecoming Saturday, where the parade lines up. `await ODD()` from `tools/oddities.js` checks them in the page, and `await SHOW.rides()` from `tools/show.js` draws them side by side.

## On foot and other people
In Free Play you start on the sidewalk with your cars parked close by (`settleIn` in `game.js`). WASD walks the way you press on screen, Shift runs, Space jumps, H waves. F gets in or out, always on foot in between, and picks the vehicle you face when several are close. G only gets out, and getting out at speed means a tumble. A car that hits you knocks you over for a moment and that is all.

`people.js` moves everyone else along the map's real footpaths and sidewalks. They wait for a gap before crossing and dive clear of anything coming at them. Nobody is ever hurt, and scaring them only draws the police. `tools/test_people.js` drives cars straight at them to check that.

The snowmobile is winter only. It is quickest off the road, and one is usually parked near where you start.

## Bridges, ramps and sunken freeways
`heights.js` gives every road a height when the page loads. The map says which road passes over which, but not how high, so heights are worked out: where a freeway crosses above a street it rises 5.6 m, where a street crosses above a freeway the street stays level and the freeway sinks into a trench (as I-496 does downtown), and river bridges sit 1.8 m above the water. Ramps and nearby streets slope to meet them. You get on and off a freeway at its ramps, and railings hold you on unless you jump them. Underneath, you show as the same golden shape as behind a building. Where a freeway loses a lane, the narrower part starts wide and eases in over about 30 m.

Traffic, police, pedestrians, lamps, shadows and tire marks all follow the height they are on. `node tools/test_heights.js` checks the room under every bridge, the slopes, and that each lane is clear (`V=1` lists the odd spots). `await BRIDGES()` from `tools/bridges.js` drives over and under them in the page.

## Big Penny
Five streets in the map go under the railroad: South Pennsylvania Avenue, Farm Lane (twice), East Saginaw Street and East Oakland Avenue. The tracks stay level and the street dips, as deep as the clearance posted on the map asks for. `tools/rails.py` finds them (`under` in `data/main.js`), `heights.js` digs them, and `penny.js` draws the concrete.

The one on Pennsylvania Avenue is posted at 12 feet 0 inches and has teeth, googly eyes that follow you, and a sign with her score. Anything taller, which means the moving truck and the cone on the ice cream truck, gets munched: yours bounces off, and other drivers sit there for a moment, lose a bit of roof and carry on. Every bite counts, and the count is kept in the browser. The total starts at 72. In the year mode the yearly number starts over at New Year, and she catches about 19 a year while you are elsewhere. `node tools/test_penny.js` checks the clearances, who fits and the score.

## Handling
Real specs set each car's character, then `ARCADE` in `cars.js` exaggerates them: more push, more grip, long powered drifts and a boost. Turn those numbers down to get closer to the real cars.

## Sound
Every sound is made by the game itself; there are no recordings. `engines.js` holds one voice per kind of engine (`ENGINES`), which vehicle has which (`VOICES`), and a gearbox that changes gear. Most engines are loops drawn firing by firing at several speeds and blended. The motorcycle, moped, tractor and excavator run live in `live.js`, one cylinder firing at a time, so they never repeat. Browsers without audio worklets use a simpler way to run the same code.

Each engine has a `taste`: `warm` is round and quiet, `wild` is raw with a louder exhaust. The Tesla has a motor whine. The CR-V holds its revs like a CVT, and its engine shuts off when coasting slowly. `sound.js` adds wind, tires, crashes, horns and sirens. `node tools/test_engines.js` checks every engine, and `tools/test_sound.html` (through a local server) renders drives and prints levels.

## Taxi fares
Take any taxi and its light comes on: someone nearby waves from the curb, and there is no clock until they get in. Stop next to them, then stop in the ring at their destination. Longer trips pay more. Getting there fast earns the full tip, and every hard knock costs a fifth of it. The clock carries over from fare to fare and gets tighter, and the shift ends when it runs out or you leave the cab. Police and local events stay on until your first passenger. The amounts and times are `fare` and `tip` in `missions.js`. Medal amounts are estimates, because the test driver gets stuck too often to be a fair measure. `await TAXI()` from `tools/taxi.js` checks it in the page.

## Boats
Speedboats and jet skis are tied up along the rivers and around Lake Lansing. Walk or swim up to one and press F. They pass under the bridges, slide wide in turns, and get stuck on land, where R floats them again. There are fewer in winter. `await BOATS()` from `tools/boats.js` checks them in the page.

## Time, seasons and weather
Pick them in the garage or press 1, 2 and 3 while driving. You can also pick a month and a day: the town then looks the way it does on that day of the year, with its decorations and its event, and 5 moves on to the next day. Changing to a season that month is not in clears the day. The choice is kept in the browser; a snowy night is the default. "Passing by" runs a full day in 12 minutes and "Changing" switches the weather every minute or two. All colours and amounts are in `sky.js`: light and shadow by hour (`DAY`), ground, roof and leaf colours (`SEASONS`, `LEAVES`), and rain, snow, fog and street grip (`WEATHER`). Plow missions always switch to winter and change back afterwards. Seconds per hour is `HOUR`.

## Vehicles and rarity
`FLEET` in `cars.js` sets each vehicle's tier (common to legendary), its chance on the street and in parking lots (out of about 1000), its seasons and its colours. Only one of each rare kind is in traffic at a time. Plows are winter only and depend on the snow; tractors keep to the south and east edges; convertibles wait for dry, warm weather. Taking a new kind pays more the rarer it is, and the garage lists what you have found.

## Emergency vehicles
Traffic pulls to the curb and stops for any vehicle with its siren on, and holds at junctions ahead of it (`giveWay` in `traffic.js`). It works for ambulances, fire engines and some police cars in traffic, for police chasing you, and for the one you drive. `node tools/test_siren.js` checks it (add `-5900 800` for Lansing).

## The homecoming parade
On homecoming Saturday in October, or whenever you pick it in Free Play, a parade goes down Abbot Road, along Grand River Avenue and down Farm Lane, like the real one. `parade.js` holds the route, the line-up (`ORDER`), the closed streets and the places people watch from; `paradeStep` in `game.js` runs it. The real parade is usually on Friday evening. Here it is on Saturday morning, before the game. The floats and the band's tune are invented.

Those streets close (`close` in `traffic.js`): traffic stays out of them and out of streets that only lead there, and turns round if it has to. Barriers and signs stand across the side streets, and you can drive through them. Park in front of the parade and it waits. Drive along with it for points, more in a float. Anything you knock out of line finds its way back, and the band dives clear like everybody else. `node tools/test_parade.js` checks the route and ten minutes of traffic around it, and `await HOMECOMING()` from `tools/parade.js` checks the rest in the page.

## Halloween
In October about three houses in five put decorations up, each on its own day from Monday to Saturday: jack-o'-lanterns by the door, lights along the eaves, and tombstones, blow-up ghosts, skeletons, spiders or scarecrows on the lawn. `spook.js` holds who joins in, when, and how a group finds its next door; the rest is under "Halloween" in `game.js`. It all comes down for November, and it all smashes.

Trick-or-treating is on Sunday evening from 6:00 to 8:30, about nine minutes of play, or whenever you pick Halloween in Free Play. Children in eight costumes go from door to door with a grown-up and a flashlight, traffic is light, and you can walk up to any decorated house for candy yourself. There is a surprise for your third door, and one vehicle that only comes out that day. `node tools/test_spook.js` checks the houses, the calendar and a walk down a street; `await SPOOKY()` (load `tools/play.js` and `tools/spook.js` in the page) checks it in the game.

## Christmas
In December about four houses in five put lights up, each on its own day from Monday to Friday, with wreaths, reindeer, candy canes, little trees, presents and snowmen on the lawn. Wreaths appear on the street lamps and lights wind around evergreens all over town, a few more each day. `xmas.js` holds who joins in and when; the rest is in `game.js` beside Halloween, and both use the same front lawns and the same way of walking from door to door.

A big tree stands in front of the Capitol all week. On Wednesday at 6:00 PM a crowd gathers and it is lit, with fireworks. The real one is lit in November. On Christmas Eve, Friday from 6:00 to 9:00 PM, carolers go from house to house and every door on foot has something from the kitchen. One vehicle is only out in December. Both events are in Free Play under In town. `node tools/test_xmas.js` checks the plan and `await MERRY()` (load `tools/play.js` and `tools/xmas.js` in the page) checks it in the game.

## Potter Park Zoo
The zoo is laid out by hand: 26 exhibits with about 70 animals, each about where it is on the zoo's 2026 map, beside the real paths and buildings. It is best on foot. Fences are solid at every height, so nothing with wheels gets in, and nothing in there can be hurt.

- `zoo.js` holds who lives where (`YARDS`), how each kind behaves (`KINDS`), and what they do: wander, nap, climb, swim, and come over, stare or keep away when you walk up. Wave with H and see who cares.
- `beasts.js` draws them as stacks of small flat shapes, like the cars and people. Small animals are drawn larger than life (`SIZE`). The same drawings fill the "Zoo animals" page in the menu, which lists everyone you have spotted, with hints for the rest. It is kept in the browser.
- `calls.js` makes their voices from oscillators and noise. The emu's comes from its throat pouch.
- On December evenings, or with Christmas Eve or the tree lighting picked in Free Play, the zoo lights up, as the real one does.

Names on the signs are ones listed on the zoo's own website at the end of 2026. Animals move and zoos change, so correct them in `YARDS`, and in the list in `tools/test_zoo.js`. Fence lines, rocks, perches and signs are invented, and the drawings are original. This is a fan-made tribute, not connected with the zoo. `node tools/test_zoo.js` checks the fences and hours of wandering; `await ZOO()` (load `tools/play.js` and `tools/zoo.js` in the page) checks it in the game.

## Road work
Every month of the year, and every visit to Free Play, about 26 stretches of road are dug up, and only six in winter. `works.js` picks them from a number (the month), so a saved year finds the same ones again. Most close the kerb lane behind a line of barrels, and traffic merges and slows down. The others close a whole street between two junctions, and traffic goes around, with the same `close` the parade uses. Streets are only closed where everybody can still get out.

Orange lines on both maps show where they are, with a small barrel on the big one. The barrels, signs and arrow boards burst like everything else in `KIND`. The excavator, road roller and dump truck only turn up at road work, and you can take them. Missions clear the work away so times stay fair, and in October it keeps away from the parade. `node tools/test_works.js` plans forty months and drives traffic past eight sites, and `await ROADWORK()` from `tools/works.js` checks the rest in the page.

## Local events
Game day, snow day and Capitol fireworks are listed in `town.js`. "Surprise me" starts one now and then while you drive; they pause during missions. The view stays with you. Near the stadium or the Capitol a prompt offers V (or a tap) to watch the show; V again or driving off goes back.

## Police chases
Smashing things raises `heat` in `game.js` (`trouble`). When it fills, a chase starts and points go into a pot. Six seconds out of sight banks it; being stopped next to a police car loses it. There are none during missions, and the garage can turn them off. `tools/chase_bot.js` is a test driver.

## Golden ducks
Fifteen are hidden. Places, hints and paints are in `DUCKS` in `town.js`, and the vehicles for finishing an area in `PRIZES`. `tools/find_spots.js` finds open ground that a car can reach. Found ducks are kept in the browser.

## Look
The starting look is a snowy pixel-art night. Camera tilt is `GY` and `KZ` at the top of `game.js`. Colours of the ground are in `C` at the top of `ground.js`, with the seasonal ones in `sky.js`. The texture of grass, snow, water and asphalt comes from `natural` in `game.js`, which runs on the graphics card. The camera angle is a free value (`cam.a`), and quarter turns keep pixels crisp.
Spots of street lamps are partly invented: OSM has 50 of them on this map. The pixel font is Silkscreen (OFL, in `vendor/`).

## Trains
- Trains run on the real main lines through Lansing, East Lansing, Okemos and Haslett. Near the tracks one comes by every two to four minutes. Freight trains have engines, boxcars, grain hoppers, tank cars, containers, scrap and new cars; on the double track a passenger train shows up now and then.
- At 29 street-level crossings the lights flash, the bell rings and the gates come down, and traffic and people wait. Drivers also stay off the tracks when there is no room on the other side. Road bridges over the tracks are high enough for a train.
- A train cannot stop. What stands on the tracks is thrown clear, you included, and that is all it costs. You can also snap a gate, beat the train, or jump over one.
- In Free Play, "Trains" sets how often they come: now and then, one after another, or none.
- `node tools/test_trains.js` checks the tracks, the gates and the traffic that waits. `tools/rails.py` takes the tracks from the map.

## Files
- `game.js` renderer, collisions, camera, menus. `ground.js` paints the ground. `cars.js` specs, physics and car artwork. `looks.js` building styles. `sound.js` audio, with the engines in `engines.js` and `live.js`. `sky.js` time, seasons and weather. `heights.js` bridges, ramps and trenches. `traffic.js` the street network and other drivers. `people.js` pedestrians. `year.js` the calendar. `zoo.js`, `beasts.js` and `calls.js` the zoo. `penny.js` the railroad's bridges over streets. `trains.js` the trains, their crossings and their sounds.
- `data/main.js` and `data/s/` are generated. Don't edit it by hand.

## Missions
Press J for the list. Stops, limits and gold times (`par`) are all in the `JOBS` list at the top of `missions.js`; the same file finds the quickest way by street. `node tools/test_missions.js` checks that every stop can be reached. `tools/bot.js` is a test driver that plays a mission through the real controls. Gold times are estimates based on its runs. Best times are kept in the browser.

## Rebuild or grow the map
1. Download the Michigan extract and cut out the area: the two commands at the top of `tools/extract_osm.py`. To grow the map, widen its box and `BBOX` in `tools/build_map.py`.
2. Build: `tools/.venv/Scripts/python tools/build_map.py` (about two minutes).
3. Checks: `node tools/test_physics.js` and `node tools/test_traffic.js` (add `-6000,800` to test downtown Lansing).

The map is cut into 640 m squares, one file each in `data/s`. The game loads the ones near the car, builds them a few milliseconds per frame, and drops them again far behind. `data/main.js` holds what the whole map needs: every road, the water, outlines for the map view, and the starting places (`places` in `build_map.py`).

## Ideas for later
Multiplayer with names over the cars, and more cars and missions. (Traffic, vehicle switching, Lansing and Okemos, missions, and day/night, seasons and weather are done.)

## Credits
Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, available under the Open Database License (ODbL). This covers everything in `data/`. The font is Silkscreen (OFL) and polygon filling uses earcut (ISC); their licences are in `vendor/`. A fan-made demo, not affiliated with MSU, Tesla or Honda.
