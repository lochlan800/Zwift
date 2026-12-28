# Things in the game made by other people

## People (crowd, pavements, the rider): Microsoft Rocketbox avatar library

The bodies, clothes, faces and recorded movements in `src/people/cast.bin` come from the
[Microsoft Rocketbox avatar library](https://github.com/microsoft/Microsoft-Rocketbox). They were changed for the game:
fewer bones and triangles, smaller pictures, a natural half smile, recolourable clothes, printed words painted out
(see `tools/people`).

The rider in `src/ride/rider.bin` (`Sports_Male_01`) comes from the same library: the body, face and skin. It was folded into a
riding position, its calves, thighs and arms were reshaped (see `tools/rider/legs.py`), and it wears cycling kit, helmet, glasses, gloves and shoes made for this game (see `tools/rider`).

The library is under the MIT licence:

> MIT License
>
> Copyright (c) 2020 Microsoft
>
> Permission is hereby granted, free of charge, to any person obtaining a copy
> of this software and associated documentation files (the "Software"), to deal
> in the Software without restriction, including without limitation the rights
> to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
> copies of the Software, and to permit persons to whom the Software is
> furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all
> copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
> IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
> FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
> AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
> LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
> OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
> SOFTWARE.

The same notice is inside the game's page itself (a comment in `index.html`), because the page is what people receive. The figures come
in files beside the page (`data/people.*.json`, `data/rider.*.json`); each names where it is from and points to that notice.

## Dogs: the dog in dm_control

The four dogs in `src/people/dogs.bin` are made from the skin and bones of the dog in
[dm_control](https://github.com/google-deepmind/dm_control) (`dog_skin.skn`, version 1.0.54),
Copyright 2020 The dm_control Authors, under the Apache License 2.0 (full text: `docs/licenses/apache-2.0.txt`).

What was changed (see `tools/dogs`): the hound was reshaped into a Labrador, a lurcher, a German shepherd and a terrier, given
eyeballs, collars, painted hair and new coat patterns, and brought down to fewer bones and triangles. The original picture is not
used. The way they walk is worked out in `src/people/dogs.js` and does not come from dm_control.

The notice and the whole licence are also inside the game's page (a comment in `index.html`), because the page is what people receive.
The dogs come in a file beside the page (`data/dogs.*.json`), which names where they are from and points to that notice.

## Cars, van, camper and buses: vehicles of the CARLA simulator

The eleven vehicles in `src/cars/cars.bin` are made from vehicles of the [CARLA simulator](https://carla.org)
([source](https://github.com/carla-simulator/carla)). CARLA's own assets are published under the
[Creative Commons Attribution 4.0 International licence (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/).

What was changed (see `tools/cars`): badges, lettering and the original number plates were taken off; the steering wheel sits on the
right and the number plates are British and made up; lamps, grilles, wheels and colours are new or repainted; the photo-like pictures of
the older cars are not used, only their shapes and plain average colours; the shading is worked out again; every vehicle was brought
down from some 15,000-136,000 triangles to three light versions. The makers of the real vehicles have nothing to do with this game.

The man and the woman at the wheel come from the Microsoft Rocketbox avatar library (MIT licence, above), sat down by `tools/cars/driver.py`.

The vehicles come in a file beside the page (`data/cars.*.json`), which carries the credit and the link to the licence too.

The street that is mirrored in the paint (`src/cars/street.webp`) was photographed inside this game (`tools/cars/street.py`).

## Skies, ground, walls, bark, rooms and plants: Poly Haven

The pictures in `public/hd/` (they lie beside the page as `hd/*.webp`) and the asphalt inside the page were made from free scans and
photographs of [Poly Haven](https://polyhaven.com). They are [CC0](https://creativecommons.org/publicdomain/zero/1.0/): free for any
use, no credit needed. They were cut, evened out, recoloured, mixed and made smaller for the game.

| used for | from |
|---|---|
| skies | `kloofendal_48d_partly_cloudy_puresky`, `mud_road_puresky` |
| walls and roofs | `red_brick`, `red_brick_03`, `brick_4`, `sandstone_blocks_05`, `rough_block_wall`, `sandstone_blocks_08`, `grey_plaster`, `grey_roof_tiles_02`, `roof_slates_03`, `roof_09`, `grey_roof_01` |
| paving | `large_square_pattern_01`, `cobblestone_floor_08`, `concrete_pavement` |
| roads | `asphalt_02`, `aerial_asphalt_01`, `asphalt_07` |
| ground off the road | `brown_mud_03`, `stadium_limestone_gravel_floor`, `grass_ground`, `forest_leaves_03` |
| bark | `bark_brown_02`, `japanese_zelkova_bark`, `tree_bark_03`, `japanese_sycamore`, `jolcham_oak_bark_01`, `pine_bark` |
| plants | `fern_02`, `nettle_plant`, `weed_plant_02`, `shrub_03`, `periwinkle_plant`, `dandelion_01` |
| rooms behind windows | `lythwood_lounge`, `lythwood_room`, `reading_room`, `anniversary_lounge`, `combination_room`, `hotel_room`, `relax_inn_seaview_suite`, `kiara_interior`, `blinds` |
| shops behind windows | `comfy_cafe`, `decor_shop`, `witsand_woolshop`, `gear_store`, `warm_bar` |

The turf, the hedge, the flowers, berries, seed heads and leaf outlines are drawings made for this game. So are the animals
(`src/world/beasts.js`), the street furniture, the cafes, the signs and the shop names, which are all made up.

## Far hills: Terrain Tiles

The hills beyond the edge of the map (`src/data/far.bin`, made by `tools/farland.py`) come from the open "Terrain Tiles" collection
that Mapzen put together (now part of the [Registry of Open Data on AWS](https://registry.opendata.aws/terrain-tiles/)), brought down
to one height every 200 m. The collection asks for these credits for this part of the world
([full list](https://github.com/tilezen/joerd/blob/master/docs/attribution.md)):

- Europe terrain data produced using Copernicus data and information funded by the European Union - EU-DEM layers;
- United Kingdom terrain data © Environment Agency copyright and/or database right 2015. All rights reserved;
- global GMTED2010 and SRTM terrain data courtesy of the U.S. Geological Survey.

## The laptop app: Electron and Chromium

The Windows app is the game inside [Electron](https://www.electronjs.org) (MIT licence, Copyright (c) Electron contributors and
Copyright (c) 2013-2020 GitHub Inc.), which contains [Chromium](https://www.chromium.org/Home), Node.js, V8, FFmpeg and other parts under
their own licences. The official build is used (version and checksum: `desktop/electron.json`); only its icon, name and start switches
are changed. Both licence texts are installed with the app, in the folder `licences` beside the program (`Electron.txt`, `Chromium.html`).

## Looked at, never used in the game

To see what Horbury's houses, shops and walls really look like, photographs on Wikimedia Commons (most of them from the Geograph
project, CC BY-SA) and Mapillary (CC BY-SA 4.0) were looked at. No picture of theirs, and no part of one, is in the game or in this
repository.
